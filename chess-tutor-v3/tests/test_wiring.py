"""Settings wiring, chat, fallbacks and production static serving (all offline)."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path
from typing import Any

import chess
import chess_tutor_api.app as app_module
import pytest
from chess_tutor.config import Settings
from chess_tutor.engine.hybrid import HybridEngine
from chess_tutor.explain.chat import ChatContext, PositionChat
from chess_tutor.lichess import LichessGame
from chess_tutor_api.app import create_app
from chess_tutor_api.session import Services, Session, lichess_factory, services_from_settings
from fastapi.testclient import TestClient
from helpers import FakeProvider, fake_services, wait_for

BASE_SETTINGS = Settings(
    openai_api_key=None,
    openai_base_url="https://example.invalid/v1/",
    openai_model="test-model",
    chess_api_ws_url="wss://example.invalid/v1",
    chess_api_depth=10,
    multipv=3,
    blunder_threshold_cp=80,
)


def settings(**overrides: Any) -> Settings:
    return replace(BASE_SETTINGS, **overrides)


# -- settings → services ---------------------------------------------------------- #
def test_services_without_keys_play_the_local_engine() -> None:
    services = services_from_settings(settings())
    assert isinstance(services.engine, HybridEngine)
    assert services.engine.has_llm is False
    assert services.chat is None
    assert services.lichess_factory is None
    assert services.lichess_token is None


def test_services_with_keys_enable_chat_and_lichess() -> None:
    services = services_from_settings(
        settings(openai_api_key="sk-test", lichess_token="lip_test", lichess_bot="maia9")
    )
    assert isinstance(services.chat, PositionChat)
    assert services.lichess_factory is not None
    assert services.lichess_token == "lip_test"  # also sent with puzzle requests


def test_lichess_factory_builds_an_unstarted_game() -> None:
    factory = lichess_factory(settings(lichess_token="lip_test", lichess_bot="maia1"))
    assert factory is not None
    game = factory(chess.BLACK)
    assert isinstance(game, LichessGame)
    assert game.bot == "maia1" and game.human_color == chess.BLACK
    assert game.stopped is False  # no thread, no network until start()
    assert lichess_factory(settings()) is None


# -- chat ------------------------------------------------------------------------------ #
class FakeChat(PositionChat):
    """Answers instantly and cites the first fact, like a well-behaved LLM."""

    def __init__(self) -> None:  # no OpenAI client
        self.questions: list[str] = []

    def ask(self, context: ChatContext, history: list[tuple[str, str]], question: str) -> str:
        self.questions.append(question)
        first = next(iter(context.squares), None)
        return f"**Develop** your pieces [{first}]." if first else "Develop your pieces."


def test_chat_round_trip_cites_squares() -> None:
    chat = FakeChat()
    with TestClient(
        create_app(lambda: Services(engine=HybridEngine(FakeProvider()), chat=chat))
    ) as c:
        assert c.get("/api/state").json()["chatEnabled"] is True
        res = c.post("/api/chat", json={"question": "What is the plan?"})
        assert res.status_code == 200
        state = wait_for(c, lambda s: len(s["chat"]) == 2 and not s["chatBusy"])
    assert chat.questions == ["What is the plan?"]
    assert state["chat"][0] == {"role": "user", "text": "What is the plan?"}
    assert state["chat"][1]["role"] == "assistant"
    assert "Develop" in state["chat"][1]["text"]


def test_chat_rejects_empty_questions() -> None:
    with TestClient(create_app(fake_services)) as c:
        assert c.post("/api/chat", json={"question": ""}).status_code == 422


# -- review fallbacks --------------------------------------------------------------- #
class BrokenProvider(FakeProvider):
    def analyse(self, fen: str, *, multipv: int, depth: int):  # type: ignore[override]
        raise RuntimeError("engine offline")


def test_hypothetical_review_falls_back_to_board_facts() -> None:
    session = Session(Services(engine=HybridEngine(BrokenProvider())))
    review = session.review_hypothetical(chess.Board(), chess.Move.from_uci("g1f3"))
    assert review.san == "Nf3"
    assert review.points  # board facts still explain the move


def test_review_rejects_a_bad_position() -> None:
    with TestClient(create_app(fake_services)) as c:
        res = c.post("/api/review", json={"fen": "not a fen", "uci": "e2e4"})
    assert res.status_code == 422


# -- production static serving ------------------------------------------------------ #
@pytest.fixture
def built_web(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Chess Tutor</title>")
    (tmp_path / "assets" / "app.js").write_text("console.log('hi')")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    monkeypatch.setattr(app_module, "WEB_DIST", tmp_path)
    return tmp_path


def test_serves_the_built_ui_with_spa_fallback(built_web: Path) -> None:
    with TestClient(create_app(fake_services)) as c:
        assert "Chess Tutor" in c.get("/").text
        assert "Chess Tutor" in c.get("/puzzles").text  # client-side route
        assert c.get("/assets/app.js").text == "console.log('hi')"
        assert c.get("/favicon.svg").text == "<svg/>"
        assert c.get("/api/state").headers["content-type"] == "application/json"


def test_spa_fallback_does_not_escape_the_build_dir(built_web: Path) -> None:
    (built_web.parent / "secret.txt").write_text("nope")
    with TestClient(create_app(fake_services)) as c:
        res = c.get("/..%2Fsecret.txt")
    assert "nope" not in res.text
