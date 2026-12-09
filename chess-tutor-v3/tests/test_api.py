"""API tests: the real v2 core with a fake (offline) analysis provider."""

from __future__ import annotations

from collections.abc import Iterator

import chess
import httpx
import pytest
from chess_tutor_api.app import create_app
from chess_tutor_api.puzzles import PuzzleError, fetch_puzzle, parse_puzzle
from chess_tutor_api.session import Session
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
RAPID_RESPONSE = {
    "puzzles": [
        {
            "puzzleid": "abc12",
            "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
            "moves": ["f1b5", "a7a6"],
            "rating": 1500,
            "themes": ["opening"],
        }
    ]
}


def test_parse_puzzle() -> None:
    p = parse_puzzle(RAPID_RESPONSE)
    assert p["id"] == "abc12" and p["solution"] == ["f1b5", "a7a6"] and p["rating"] == 1500
    with pytest.raises(PuzzleError):
        parse_puzzle({"puzzles": []})


async def test_fetch_puzzle_sends_key_and_parses() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["key"] = request.headers["x-rapidapi-key"]
        seen["rating"] = request.url.params["rating"]
        return httpx.Response(200, json=RAPID_RESPONSE)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        p = await fetch_puzzle(http, api_key="secret")
    assert p["fen"].startswith("r1bqkbnr")
    assert seen == {"key": "secret", "rating": "1500"}


async def test_fetch_puzzle_without_key() -> None:
    async with httpx.AsyncClient() as http:
        with pytest.raises(PuzzleError, match="RAPID_API_KEY"):
            await fetch_puzzle(http, api_key="")


def test_puzzle_endpoint_reports_missing_key(client: TestClient, monkeypatch) -> None:
    monkeypatch.delenv("RAPID_API_KEY", raising=False)
    res = client.get("/api/puzzle")
    assert res.status_code == 502
    assert "RAPID_API_KEY" in res.json()["detail"]


def test_finished_position_reports_the_result() -> None:
    session = Session(fake_services())
    for san in ("f3", "e5", "g4", "Qh4#"):
        session.controller.board.push_san(san)
    assert session.snapshot()["eval"]["words"] == "Black wins by checkmate"


async def test_fetch_puzzle_reports_network_errors() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        with pytest.raises(PuzzleError, match="Could not reach"):
            await fetch_puzzle(http, api_key="secret")
