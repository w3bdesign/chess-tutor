"""Shared test doubles: the real v2 core with an offline analysis provider."""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any

import chess
from chess_tutor.engine.hybrid import HybridEngine
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor.engine.provider import AnalysisProvider
from chess_tutor_api.session import Services
from fastapi.testclient import TestClient


class FakeProvider(AnalysisProvider):
    """Ranks legal moves alphabetically by UCI; scores are flat. Never hits the network."""

    def __init__(self) -> None:
        self.calls = 0

    def analyse(self, fen: str, *, multipv: int, depth: int) -> Analysis:
        self.calls += 1
        board = chess.Board(fen)
        moves = sorted(board.legal_moves, key=lambda m: m.uci())[:multipv]
        lines = [
            CandidateLine(
                move_uci=m.uci(),
                move_san=board.san(m),
                score_cp=20 - 10 * i,
                pv=[m.uci()],
                rank=i + 1,
            )
            for i, m in enumerate(moves)
        ]
        return Analysis(fen=fen, candidates=lines, depth=depth)

    def close(self) -> None:
        pass


def fake_services() -> Services:
    return Services(engine=HybridEngine(FakeProvider()))


def wait_for(
    client: TestClient, predicate: Callable[[dict[str, Any]], Any], timeout: float = 5.0
) -> dict[str, Any]:
    deadline = time.monotonic() + timeout
    state = client.get("/api/state").json()
    while time.monotonic() < deadline:
        state = client.get("/api/state").json()
        if predicate(state):
            return state
        time.sleep(0.05)
    raise AssertionError(f"condition not met; last state: {state['status']!r}")
