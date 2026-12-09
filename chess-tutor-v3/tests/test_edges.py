"""Error paths and rarely reached branches of the API and view-model."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

import chess
import chess_tutor_api.app as app_module
import pytest
from chess_tutor.engine.hybrid import HybridEngine
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor_api.app import Hub, create_app
from chess_tutor_api.session import Services, Session
from fastapi import WebSocket
from fastapi.testclient import TestClient
from helpers import FakeProvider, fake_services, wait_for


class MateProvider(FakeProvider):
    """Claims the side to move mates in two with its first legal move."""

    def analyse(self, fen: str, *, multipv: int, depth: int) -> Analysis:
        board = chess.Board(fen)
        move = sorted(board.legal_moves, key=lambda m: m.uci())[0]
        line = CandidateLine(
            move_uci=move.uci(),
            move_san=board.san(move),
            score_cp=None,
            mate=2,
            pv=[move.uci()],
            rank=1,
        )
        return Analysis(fen=fen, candidates=[line], depth=depth)


def test_forced_mate_is_put_in_words() -> None:
    with TestClient(create_app(lambda: Services(engine=HybridEngine(MateProvider())))) as c:
        state = wait_for(c, lambda s: s["eval"]["mate"] is not None)
    assert state["eval"]["words"] == "White has a forced mate in 2"


def test_stalemate_is_reported_as_a_draw() -> None:
    session = Session(fake_services())
    session.controller.board.set_fen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
    assert session.snapshot()["eval"]["words"] == "Draw (stalemate)"


def test_no_legal_targets_on_the_tutors_turn() -> None:
    with TestClient(create_app(fake_services)) as c:
        c.post("/api/new", json={"color": "black"})
        # The tutor is White and thinks first; until it moves the human has no targets.
        assert c.get("/api/legal/e7").json() == []


@pytest.mark.parametrize("body", [{}, {"ply": 1, "delta": 1}])
def test_view_needs_exactly_one_of_ply_or_delta(body: dict[str, int]) -> None:
    with TestClient(create_app(fake_services)) as c:
        assert c.post("/api/view", json=body).status_code == 422


def test_without_a_build_only_the_api_is_served(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(app_module, "WEB_DIST", tmp_path / "missing")
    with TestClient(create_app(fake_services)) as c:
        assert c.get("/").status_code == 404
        assert c.get("/api/state").status_code == 200


# -- the background loop -------------------------------------------------------------- #
class FakeSocket:
    def __init__(self, *, dead: bool = False) -> None:
        self.dead = dead
        self.sent: list[Any] = []

    async def send_json(self, data: Any) -> None:
        if self.dead:
            raise RuntimeError("connection closed")
        self.sent.append(data)


async def test_push_drops_dead_sockets_and_keeps_serving_the_rest() -> None:
    hub = Hub(Session(fake_services()))
    alive, dead = FakeSocket(), FakeSocket(dead=True)
    hub.sockets.update(cast("set[WebSocket]", {alive, dead}))  # duck-typed stand-ins
    await hub.push()
    assert hub.sockets == {alive}
    assert len(alive.sent) == 1
    await hub.push()  # nothing changed: nothing sent
    assert len(alive.sent) == 1


async def test_a_failing_tick_is_logged_and_the_loop_continues(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    hub = Hub(Session(fake_services()))
    ticks = 0

    def tick() -> None:
        nonlocal ticks
        ticks += 1
        if ticks == 1:
            raise RuntimeError("engine hiccup")

    async def sleep(_: float) -> None:
        if ticks >= 2:
            raise SystemExit  # stop the endless loop after the second tick

    monkeypatch.setattr(hub.session, "tick", tick)
    monkeypatch.setattr(app_module.asyncio, "sleep", sleep)
    with pytest.raises(SystemExit):
        await hub.run()
    assert ticks == 2
    assert "tick failed: RuntimeError('engine hiccup')" in capsys.readouterr().out
