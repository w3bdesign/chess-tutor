"""LichessGame branches: result wording, stopping, connecting and following the game.

The background steps (_run, _connect, _follow) are called directly with scripted
streams and a fake clock, so no thread timing is involved."""

from __future__ import annotations

import threading
from dataclasses import replace
from typing import Any

import chess
import pytest
from chess_tutor.lichess.client import LichessError
from chess_tutor.lichess.session import GameSnapshot, LichessGame, describe_end

Event = dict[str, Any]


class Stream:
    """Replays items; ``None`` means "no event yet". Ends when the script runs out."""

    def __init__(self, items: list[Event | None], *, connected: bool = False) -> None:
        self.items = list(items)
        self.closed = False
        if connected:
            self.connected = threading.Event()
            self.connected.set()

    @property
    def ended(self) -> bool:
        return not self.items

    def get(self, timeout: float) -> Event | None:
        return self.items.pop(0) if self.items else None

    def close(self) -> None:
        self.closed = True


class Client:
    def __init__(self, events: Stream | None = None, games: list[Stream] | None = None) -> None:
        self.events = events or Stream([])
        self.games = list(games or [])
        self.calls: list[tuple[Any, ...]] = []
        self.fail: set[str] = set()

    def _call(self, name: str, *args: Any) -> None:
        self.calls.append((name, *args))
        if name in self.fail:
            raise LichessError(f"{name} refused")

    def stream_events(self) -> Stream:
        return self.events

    def challenge(self, username: str, **kw: Any) -> str:
        self._call("challenge", username)
        return "c1"

    def cancel_challenge(self, cid: str) -> None:
        self._call("cancel", cid)

    def stream_game(self, game_id: str) -> Stream:
        return self.games.pop(0) if self.games else Stream([])

    def make_move(self, game_id: str, uci: str) -> None:
        self._call("move", game_id, uci)

    def abort(self, game_id: str) -> None:
        self._call("abort", game_id)

    def resign(self, game_id: str) -> None:
        self._call("resign", game_id)


class Clock:
    def __init__(self, step: float = 0.0) -> None:
        self.now = 0.0
        self.step = step

    def __call__(self) -> float:
        self.now += self.step
        return self.now


def game(client: Any, **kw: Any) -> LichessGame:
    return LichessGame(
        client, bot="maia5", human_color=chess.WHITE, clock_limit_s=1800, increment_s=0, **kw
    )


# -- result wording ------------------------------------------------------------------- #
@pytest.mark.parametrize(
    ("snap", "text"),
    [
        (GameSnapshot(status="resign", winner=None), "? resigned - ? won."),
        (GameSnapshot(status="stalemate"), "Draw by stalemate."),
        (GameSnapshot(status="draw"), "Draw."),
        (GameSnapshot(status="declined", message="maia5 is busy."), "maia5 is busy."),
        (GameSnapshot(status="error"), "Lichess game failed (error)."),
        (GameSnapshot(status="cheat"), "Game over (cheat)."),
    ],
)
def test_describe_end(snap: GameSnapshot, text: str) -> None:
    assert describe_end(snap, bot="maia5", human_color=chess.WHITE) == text


# -- public API ----------------------------------------------------------------------- #
def test_start_twice_starts_one_thread() -> None:
    g = game(Client())
    g.start()
    first = g._thread
    g.start()
    assert g._thread is first
    g.stop()


def test_waiting_for_moves_returns_on_count_end_or_timeout() -> None:
    g = game(Client())
    g._update(status="started", moves=("e2e4",))
    assert g.wait_for_move_count(1, timeout=1).moves == ("e2e4",)
    assert g.wait_for_move_count(2, timeout=0.01).moves == ("e2e4",)  # timed out


def test_moves_need_a_started_game() -> None:
    client = Client()
    g = game(client)
    with pytest.raises(LichessError, match="has not started"):
        g.send_move("e2e4")
    g._update(status="started", game_id="g1")
    g.send_move("e2e4")
    assert client.calls == [("move", "g1", "e2e4")]


@pytest.mark.parametrize(
    ("moves", "fail", "calls"),
    [
        ((), set(), [("abort", "g1")]),
        ((), {"abort"}, [("abort", "g1"), ("resign", "g1")]),
        (("e2e4", "e7e5"), set(), [("resign", "g1")]),
        (("e2e4", "e7e5"), {"resign"}, [("resign", "g1")]),  # refusal swallowed
    ],
    ids=["abort", "abort-refused-so-resign", "resign", "resign-refused"],
)
def test_stop_aborts_early_games_and_resigns_later_ones(moves, fail, calls) -> None:
    client = Client()
    client.fail = fail
    g = game(client)
    g._update(status="started", game_id="g1", moves=moves)
    g.stop()
    assert client.calls == calls


def test_stop_before_anything_started_calls_nothing() -> None:
    client = Client()
    game(client).stop()
    assert client.calls == []


def test_stop_cancels_a_pending_challenge() -> None:
    client = Client()
    g = game(client)
    g._pending_challenge = "c1"
    g.stop()
    assert client.calls == [("cancel", "c1")]


# -- background run ------------------------------------------------------------------- #
def test_run_reports_lichess_and_unexpected_errors(monkeypatch) -> None:
    client = Client()
    client.fail = {"challenge"}
    g = game(client)
    g._run()
    assert g.snapshot().status == "error" and g.snapshot().message == "challenge refused"

    g2 = game(Client())
    monkeypatch.setattr(g2, "_connect", lambda: 1 / 0)
    g2._run()
    assert g2.snapshot().message.startswith("Unexpected Lichess error: division by zero")


def test_connect_waits_for_the_stream_then_starts_on_game_start() -> None:
    events = Stream(
        [None, {"type": "challenge"}, {"type": "gameStart", "game": {"gameId": "c1"}}],
        connected=True,
    )
    g = game(Client(events))
    assert g._connect() == "c1"
    assert g.snapshot().status == "created" and events.closed


def test_connect_ignores_other_challenges_being_declined() -> None:
    events = Stream(
        [
            {"type": "challengeDeclined", "challenge": {"id": "other"}},
            {"type": "challengeCanceled", "challenge": {"id": "c1", "declineReasonKey": "later"}},
        ]
    )
    g = game(Client(events))
    assert g._connect() is None
    assert g.snapshot().message == "maia5 declined the challenge: later"


def test_connect_falls_back_to_the_list_of_ongoing_games() -> None:
    class Polling(Client):
        def __init__(self) -> None:
            super().__init__(Stream([None] * 50))
            self.polls = 0

        def ongoing_game_ids(self) -> set[str]:
            self.polls += 1
            if self.polls == 1:
                raise LichessError("busy")
            return {"c1"} if self.polls == 3 else {"another-game"}

    client = Polling()
    g = game(client, clock=Clock(step=2.0), accept_timeout_s=60)
    assert g._connect() == "c1"
    assert client.polls == 3


def test_connect_fails_if_the_event_stream_closes() -> None:
    g = game(Client(Stream([])))
    with pytest.raises(LichessError, match="event stream closed unexpectedly"):
        g._connect()


def test_connect_gives_up_quietly_when_stopped() -> None:
    g = game(Client(Stream([None] * 5)))
    g._stop.set()
    assert g._connect() is None


# -- following the game --------------------------------------------------------------- #
class NoWait(threading.Event):
    def wait(self, timeout: float | None = None) -> bool:
        return self.is_set()


def test_follow_ignores_chat_and_stops_when_the_game_ends() -> None:
    stream = Stream(
        [
            None,
            {"type": "chatLine", "text": "gl hf"},
            {"type": "gameState", "status": "started", "moves": "e2e4"},
            {"type": "gameState", "status": "mate", "moves": "e2e4 e7e5", "winner": "white"},
        ]
    )
    g = game(Client(games=[stream]))
    g._follow("g1")
    assert g.snapshot().status == "mate" and stream.closed


def test_follow_reconnects_then_gives_up() -> None:
    g = game(Client(games=[Stream([]) for _ in range(5)]))
    g._stop = NoWait()
    g._follow("g1")
    assert g.snapshot().message == "Lost the connection to the Lichess game."


def test_follow_reconnects_and_continues_the_game() -> None:
    finished = {"type": "gameFull", "state": {"status": "resign", "winner": "black"}}
    g = game(Client(games=[Stream([]), Stream([finished])]))
    g._stop = NoWait()
    g._follow("g1")
    assert g.snapshot().status == "resign"


def test_follow_stops_when_asked() -> None:
    class StopOnRead(Stream):
        def __init__(self, g: LichessGame) -> None:
            super().__init__([None])
            self.g = g

        def get(self, timeout: float) -> Event | None:
            self.g._stop.set()
            return None

    g = game(Client())
    g._stop.set()
    g._follow("g1")  # already stopped: never opens a stream

    g2 = game(Client())
    g2._client.games = [StopOnRead(g2)]
    g2._follow("g1")
    assert g2.snapshot().status == "connecting"


def test_snapshots_are_replaced_not_mutated() -> None:
    g = game(Client())
    before = g.snapshot()
    g._update(status="started")
    assert before.status == "connecting" and replace(before, status="started") == g.snapshot()
