"""API tests: the real v2 core with a fake (offline) analysis provider."""

from __future__ import annotations

import dataclasses
from collections.abc import Iterator
from typing import cast

import chess
import httpx
import pytest
from chess_tutor_api.app import create_app
from chess_tutor_api.puzzles import PuzzleError, fetch_puzzle, parse_puzzle
from chess_tutor_api.session import Session
from fastapi import FastAPI
from fastapi.testclient import TestClient
from helpers import fake_services, wait_for


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(fake_services)) as c:
        yield c


SAMPLE_PGN = """[Event "Test"]
[White "Alice"]
[Black "Bob"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *
"""


def test_initial_state(client: TestClient) -> None:
    state = client.get("/api/state").json()
    assert state["fen"] == chess.STARTING_FEN
    assert state["isHumanTurn"] is True
    assert state["humanColor"] == "white"
    assert state["moves"] == []
    assert state["chatEnabled"] is False
    assert {"white", "black"} == set(state["plans"])


def test_legal_targets(client: TestClient) -> None:
    assert client.get("/api/legal/e2").json() == ["e3", "e4"]
    assert client.get("/api/legal/e7").json() == []  # not the human's piece to move
    assert client.get("/api/legal/z9").status_code == 422


def test_move_then_tutor_replies_and_both_get_reviewed(client: TestClient) -> None:
    res = client.post("/api/move", json={"from": "e2", "to": "e4"})
    assert res.status_code == 200
    assert res.json()["moves"][0]["san"] == "e4"

    state = wait_for(client, lambda s: s["totalPly"] == 2 and s["isHumanTurn"])
    assert state["moves"][1]["color"] == "black"
    state = wait_for(client, lambda s: s["review"] is not None and s["previousReview"] is not None)
    assert state["review"]["ply"] == 1
    assert state["previousReview"]["san"] == "e4"
    assert all(set(a) == {"from", "to", "kind"} for a in state["review"]["arrows"])
    # Proactive coaching for the human's turn arrives too.
    state = wait_for(client, lambda s: s["coaching"] is not None)
    assert state["eval"]["words"]


def test_illegal_move_is_rejected(client: TestClient) -> None:
    res = client.post("/api/move", json={"from": "e2", "to": "e5"})
    assert res.status_code == 409
    assert client.post("/api/move", json={"from": "e2", "to": "x4"}).status_code == 422


def test_pgn_import_review_browse_and_export(client: TestClient) -> None:
    res = client.post("/api/pgn/import", content=SAMPLE_PGN, headers={"content-type": "text/plain"})
    assert res.status_code == 200
    state = res.json()
    assert state["analysisMode"] is True
    assert state["headers"]["White"] == "Alice"
    assert state["totalPly"] == 6

    state = wait_for(client, lambda s: s["summary"] and s["summary"]["reviewed"] == 6)
    assert state["summary"]["white"]["side"] == "Alice"

    state = client.post("/api/view", json={"ply": 2}).json()
    assert state["viewPly"] == 2 and state["atLatest"] is False
    assert state["review"]["san"] == "e5"
    state = client.post("/api/view", json={"delta": 1}).json()
    assert state["viewPly"] == 3

    pgn = client.get("/api/pgn/export").text
    assert '[White "Alice"]' in pgn and "Bb5" in pgn
    # Every reviewed move carries its explanation as a comment (python-chess 2.x API).
    assert pgn.count("{") == 6, pgn
    assert "1. e4 { " in pgn and "The position is" in pgn, pgn

    state = client.post("/api/play-from-here").json()
    assert state["analysisMode"] is False
    assert state["totalPly"] == 3
    assert state["humanColor"] == "black"


def test_bad_pgn(client: TestClient) -> None:
    res = client.post("/api/pgn/import", content="nonsense", headers={"content-type": "text/plain"})
    assert res.status_code == 422


def test_new_game_as_black_lets_tutor_open(client: TestClient) -> None:
    client.post("/api/new", json={"color": "black"})
    state = wait_for(client, lambda s: s["totalPly"] == 1)
    assert state["humanColor"] == "black"
    assert state["isHumanTurn"] is True


def test_whatif_produces_headline(client: TestClient) -> None:
    client.post("/api/whatif", json={"from": "g1", "to": "f3"})
    state = wait_for(client, lambda s: s["headline"].startswith("What if"))
    assert "Nf3" in state["headline"]
    assert state["totalPly"] == 0  # nothing was played


def test_chat_disabled_without_llm(client: TestClient) -> None:
    assert client.post("/api/chat", json={"question": "Plan?"}).status_code == 503


def test_stateless_review(client: TestClient) -> None:
    res = client.post("/api/review", json={"fen": chess.STARTING_FEN, "uci": "e2e4"})
    assert res.status_code == 200
    assert res.json()["san"] == "e4"
    assert (
        client.post("/api/review", json={"fen": chess.STARTING_FEN, "uci": "e2e5"}).status_code
        == 422
    )


def test_websocket_pushes_state_after_move(client: TestClient) -> None:
    with client.websocket_connect("/api/ws") as ws:
        first = ws.receive_json()
        assert first["totalPly"] == 0
        client.post("/api/move", json={"from": "d2", "to": "d4"})
        for _ in range(50):
            msg = ws.receive_json()
            if msg["totalPly"] >= 1:
                break
        assert msg["moves"][0]["san"] == "d4"


def test_glossary(client: TestClient) -> None:
    assert "outpost" in client.get("/api/glossary").json()


def test_promotion_choice_reaches_the_board() -> None:
    session = Session(fake_services())
    session.controller.board.set_fen("8/P6k/8/8/8/8/8/K7 w - - 0 1")
    assert session.controller.try_player_move(chess.A7, chess.A8, chess.ROOK)
    assert session.snapshot()["moves"][0]["san"] == "a8=R"


# -- puzzles ------------------------------------------------------------------- #
LICHESS_RESPONSE = {
    "game": {"id": "g1", "pgn": "e4 e5 Nf3"},
    "puzzle": {
        "id": "abc12",
        "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
        "initialPly": 3,
        "lastMove": "b8c6",
        "solution": ["f1b5", "a7a6"],
        "rating": 1500,
        "themes": ["opening", "short"],
    },
}


def lichess(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def use_lichess(client: TestClient, handler) -> None:
    """Swap the app's HTTP client for a mock (the lifespan closes the mock)."""
    state = cast(FastAPI, client.app).state
    assert client.portal is not None
    client.portal.call(state.http.aclose)
    state.http = lichess(handler)


def test_parse_puzzle() -> None:
    p = parse_puzzle(LICHESS_RESPONSE)
    assert p == {
        "id": "abc12",
        "fen": LICHESS_RESPONSE["puzzle"]["fen"],
        "solution": ["f1b5", "a7a6"],
        "rating": 1500,
        "themes": ["opening", "short"],
        "lastMove": "b8c6",
        "url": "https://lichess.org/training/abc12",
    }


def test_parse_puzzle_without_optional_fields() -> None:
    p = parse_puzzle(
        {"puzzle": {"id": "x", "fen": "8/8/8/8/8/8/8/K6k w - - 0 1", "solution": ["a1a2"]}}
    )
    assert (p["rating"], p["themes"], p["lastMove"]) == (None, [], None)


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"puzzle": None},
        {"puzzle": {"id": "x", "fen": "f", "solution": []}},
        {"puzzle": {"id": "x", "fen": "f", "solution": ["a"], "rating": "high"}},
    ],
)
def test_parse_puzzle_rejects_unexpected_payloads(payload) -> None:
    with pytest.raises(PuzzleError, match="unexpected"):
        parse_puzzle(payload)


async def test_fetch_puzzle_sends_filters_and_parses() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url.copy_with(query=None))
        seen["angle"] = request.url.params["angle"]
        seen["difficulty"] = request.url.params["difficulty"]
        seen["accept"] = request.headers["accept"]
        seen["auth"] = request.headers.get("authorization", "")
        return httpx.Response(200, json=LICHESS_RESPONSE)

    async with lichess(handler) as http:
        p = await fetch_puzzle(http, "fork", "harder")
    assert p["id"] == "abc12"
    assert seen == {
        "url": "https://lichess.org/api/puzzle/next",
        "angle": "fork",
        "difficulty": "harder",
        "accept": "application/json",
        "auth": "",
    }


async def test_fetch_puzzle_sends_the_token() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["authorization"])
        return httpx.Response(200, json=LICHESS_RESPONSE)

    async with lichess(handler) as http:
        await fetch_puzzle(http, token="lip_secret")
    assert seen == ["Bearer lip_secret"]


async def test_fetch_puzzle_reports_rate_limit() -> None:
    async with lichess(lambda r: httpx.Response(429, json={"error": "Too many requests"})) as http:
        with pytest.raises(PuzzleError, match="Wait a minute") as info:
            await fetch_puzzle(http)
    assert info.value.status_code == 429
    assert "LICHESS_TOKEN" in str(info.value)  # anonymous: suggest the token
    async with lichess(lambda r: httpx.Response(429)) as http:
        with pytest.raises(PuzzleError) as info:
            await fetch_puzzle(http, token="lip_secret")
    assert "LICHESS_TOKEN" not in str(info.value)


async def test_fetch_puzzle_reports_http_errors() -> None:
    async with lichess(lambda r: httpx.Response(500)) as http:
        with pytest.raises(PuzzleError, match="HTTP 500") as info:
            await fetch_puzzle(http)
    assert info.value.status_code == 502


async def test_fetch_puzzle_reports_non_json() -> None:
    async with lichess(lambda r: httpx.Response(200, text="<html>")) as http:
        with pytest.raises(PuzzleError, match="unexpected"):
            await fetch_puzzle(http)


async def test_fetch_puzzle_reports_network_errors() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    async with lichess(handler) as http:
        with pytest.raises(PuzzleError, match="Could not reach"):
            await fetch_puzzle(http)


def test_puzzle_endpoint_passes_filters(client: TestClient) -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url.params))
        return httpx.Response(200, json=LICHESS_RESPONSE)

    use_lichess(client, handler)
    assert client.get("/api/puzzle").json()["id"] == "abc12"
    assert client.get("/api/puzzle?angle=mateIn2&difficulty=easiest").status_code == 200
    assert seen == ["angle=mix&difficulty=normal", "angle=mateIn2&difficulty=easiest"]


def test_puzzle_endpoint_relays_the_rate_limit(client: TestClient) -> None:
    use_lichess(client, lambda r: httpx.Response(429))
    res = client.get("/api/puzzle")
    assert res.status_code == 429
    assert "Wait a minute" in res.json()["detail"]


def test_puzzle_endpoint_sends_the_session_token() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers.get("authorization", ""))
        return httpx.Response(200, json=LICHESS_RESPONSE)

    services = dataclasses.replace(fake_services(), lichess_token="lip_secret")
    with TestClient(create_app(lambda: services)) as c:
        use_lichess(c, handler)
        assert c.get("/api/puzzle").status_code == 200
    assert seen == ["Bearer lip_secret"]


@pytest.mark.parametrize("query", ["angle=notATheme", "difficulty=bogus"])
def test_puzzle_endpoint_validates_filters(client: TestClient, query: str) -> None:
    assert client.get(f"/api/puzzle?{query}").status_code == 422


def test_finished_position_reports_the_result() -> None:
    session = Session(fake_services())
    for san in ("f3", "e5", "g4", "Qh4#"):
        session.controller.board.push_san(san)
    assert session.snapshot()["eval"]["words"] == "Black wins by checkmate"
