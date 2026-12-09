"""The Lichess HTTP client and NDJSON stream against a local HTTP server (no internet)."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from chess_tutor.lichess.client import (
    LichessClient,
    LichessError,
    LichessRateLimited,
    NdjsonStream,
)


class Lichess:
    """Routes ``(method, path)`` to ``(status, body)``; records each request."""

    def __init__(self) -> None:
        self.routes: dict[tuple[str, str], tuple[int, bytes]] = {}
        self.requests: list[dict[str, Any]] = []
        self.stream_lines: list[bytes] = []
        self.stream_hold = threading.Event()  # keep the stream open until set
        self.after_hold: list[bytes] = []  # sent once the hold is released


@pytest.fixture
def lichess() -> Iterator[tuple[Lichess, str]]:
    state = Lichess()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002 - base signature
            pass

        def _handle(self, method: str) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            state.requests.append(
                {
                    "method": method,
                    "path": self.path,
                    "body": self.rfile.read(length).decode(),
                    "auth": self.headers.get("Authorization"),
                    "type": self.headers.get("Content-Type"),
                }
            )
            if self.path.startswith("/api/stream/") or self.path.startswith(
                "/api/board/game/stream/"
            ):
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.end_headers()
                for line in state.stream_lines:
                    self.wfile.write(line)
                    self.wfile.flush()
                state.stream_hold.wait(5)
                for line in state.after_hold:
                    self.wfile.write(line)
                    self.wfile.flush()
                return
            status, body = state.routes.get((method, self.path), (404, b'{"error":"Not found"}'))
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:  # noqa: N802
            self._handle("GET")

        def do_POST(self) -> None:  # noqa: N802
            self._handle("POST")

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
    thread.start()
    try:
        yield state, f"http://127.0.0.1:{server.server_address[1]}/"
    finally:
        state.stream_hold.set()
        server.shutdown()
        server.server_close()


def client(base: str) -> LichessClient:
    return LichessClient("lip_secret", base_url=base, timeout=5)


def test_a_token_is_required() -> None:
    with pytest.raises(LichessError, match="No Lichess token"):
        LichessClient("")


def test_account_and_auth_header(lichess) -> None:
    state, base = lichess
    state.routes[("GET", "/api/account")] = (200, b'{"username": "you"}')
    assert client(base).account() == {"username": "you"}
    assert state.requests[0]["auth"] == "Bearer lip_secret"
    state.routes[("GET", "/api/account")] = (200, b'["not", "an", "object"]')
    assert client(base).account() == {}


def test_challenge_sends_a_casual_form_and_reads_the_id(lichess) -> None:
    state, base = lichess
    state.routes[("POST", "/api/challenge/maia5")] = (200, b'{"challenge": {"id": "abc123"}}')
    cid = client(base).challenge("maia5", color="white", clock_limit_s=1800, increment_s=0)
    assert cid == "abc123"
    req = state.requests[0]
    assert req["type"] == "application/x-www-form-urlencoded"
    assert req["body"] == "rated=false&color=white&clock.limit=1800&clock.increment=0"
    state.routes[("POST", "/api/challenge/maia5")] = (200, b'{"id": "flat1"}')
    assert (
        client(base).challenge("maia5", color="black", clock_limit_s=60, increment_s=1) == "flat1"
    )


@pytest.mark.parametrize("body", [b'{"challenge": {}}', b"plain text", b""])
def test_unexpected_challenge_responses_are_errors(lichess, body: bytes) -> None:
    state, base = lichess
    state.routes[("POST", "/api/challenge/maia5")] = (200, body)
    with pytest.raises(LichessError, match="Unexpected challenge response"):
        client(base).challenge("maia5", color="white", clock_limit_s=60, increment_s=0)


def test_ongoing_games_read_both_id_fields(lichess) -> None:
    state, base = lichess
    games = {"nowPlaying": [{"gameId": "g1"}, {"fullId": "g2abcdefXYZ"}, "junk"]}
    state.routes[("GET", "/api/account/playing")] = (200, json.dumps(games).encode())
    assert client(base).ongoing_game_ids() == {"g1", "g2abcdef"}
    state.routes[("GET", "/api/account/playing")] = (200, b"[]")
    assert client(base).ongoing_game_ids() == set()


def test_board_actions_post_to_the_right_paths(lichess) -> None:
    state, base = lichess
    for path in (
        "/api/challenge/c1/cancel",
        "/api/board/game/g1/move/e2e4",
        "/api/board/game/g1/abort",
        "/api/board/game/g1/resign",
    ):
        state.routes[("POST", path)] = (200, b'{"ok": true}')
    c = client(base)
    c.cancel_challenge("c1")
    c.make_move("g1", "e2e4")
    c.abort("g1")
    c.resign("g1")
    assert [(r["method"], r["path"], r["body"]) for r in state.requests] == [
        ("POST", "/api/challenge/c1/cancel", ""),
        ("POST", "/api/board/game/g1/move/e2e4", ""),
        ("POST", "/api/board/game/g1/abort", ""),
        ("POST", "/api/board/game/g1/resign", ""),
    ]


def test_http_errors_rate_limits_and_unreachable_servers(lichess) -> None:
    state, base = lichess
    state.routes[("POST", "/api/board/game/g1/move/e2e5")] = (400, b'{"error":"Not your turn"}')
    with pytest.raises(LichessError, match="Lichess HTTP 400") as err:
        client(base).make_move("g1", "e2e5")
    assert err.value.status == 400
    state.routes[("GET", "/api/account")] = (429, b"slow down")
    with pytest.raises(LichessRateLimited) as limited:
        client(base).account()
    assert limited.value.status == 429
    with pytest.raises(LichessError, match="Could not reach Lichess"):
        LichessClient("t", base_url="http://127.0.0.1:9", timeout=2).account()


# -- streams -------------------------------------------------------------------------- #
def _drain(stream: NdjsonStream, timeout: float = 5.0) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    deadline = time.monotonic() + timeout
    while not stream.ended and time.monotonic() < deadline:
        event = stream.get(0.1)
        if event is not None:
            events.append(event)
    return events


def test_stream_skips_keepalives_bad_lines_and_non_objects(lichess) -> None:
    state, base = lichess
    state.stream_lines = [
        b"\n",
        b'{"type": "gameStart"}\n',
        b"not json\n",
        b"[1, 2]\n",
        b'{"type": "challenge"}\n',
    ]
    state.stream_hold.set()  # close right after the lines
    stream = client(base).stream_events()
    assert [e["type"] for e in _drain(stream)] == ["gameStart", "challenge"]
    assert stream.error is None
    assert stream.get(0) is None
    stream.close()


def test_game_stream_path_and_close_while_open(lichess) -> None:
    state, base = lichess
    state.stream_lines = [b'{"type": "gameFull"}\n']
    stream = client(base).stream_game("g1")
    assert stream.connected.wait(5)
    first = stream.get(5)
    assert first == {"type": "gameFull"}
    # close() waits for the blocked read to return, which on Lichess happens at the
    # next keep-alive; here the server ends the stream a moment later.
    threading.Timer(0.05, state.stream_hold.set).start()
    stream.close()  # closing mid-stream is not an error
    stream._thread.join(5)
    assert stream.error is None
    assert state.requests[-1]["path"] == "/api/board/game/stream/g1"


def test_stream_stops_reading_once_closed(lichess) -> None:
    state, base = lichess
    state.stream_lines = [b'{"n": 1}\n']
    stream = client(base).stream_events()
    assert stream.get(5) == {"n": 1}
    stream._closed.set()  # the flag is checked when the next line arrives
    state.after_hold = [b'{"n": 2}\n']
    state.stream_hold.set()
    stream._thread.join(5)
    assert stream.ended and stream.get(0) is None  # line 2 was read but dropped


def test_stream_connection_errors_are_kept_for_the_caller() -> None:
    stream = NdjsonStream("http://127.0.0.1:9/api/stream/event", "t", read_timeout=2)
    stream._thread.join(5)
    assert stream.ended and stream.error is not None
    stream.close()  # nothing open: still fine
