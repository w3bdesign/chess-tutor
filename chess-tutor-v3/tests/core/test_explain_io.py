"""PGN import/export and the grounded chat (fact sheet, citations, LLM call). Offline."""

from __future__ import annotations

from typing import Any

import chess
import chess.pgn
import pytest
from chess_tutor.engine import llm
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor.explain.chat import (
    ChatContext,
    ChatError,
    PositionChat,
    build_context,
    cited_squares,
)
from chess_tutor.explain.pgn import PgnError, export_pgn, load_pgn, review_comment, summary
from chess_tutor.explain.review import MoveReview, PositionCoaching


def _review(ply: int, label: str, **kw: Any) -> MoveReview:
    base: dict[str, Any] = {
        "ply": ply,
        "color": chess.WHITE if ply % 2 == 0 else chess.BLACK,
        "move_uci": "e2e4",
        "san": "e4",
        "number": "1.",
        "label": label,
        "eval_text": "the position is equal (+0.1)",
    }
    base.update(kw)
    return MoveReview(**base)


# -- PGN ------------------------------------------------------------------------------ #
@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("", "No game found"),
        ("1. e4 e5 2. Qxf7??", "Could not read the PGN"),
        ('[Event "Empty"]\n\n*', "contains no moves"),
    ],
)
def test_load_pgn_explains_what_is_wrong(text: str, message: str) -> None:
    with pytest.raises(PgnError, match=message):
        load_pgn(text)


def test_review_comment_includes_only_what_the_review_has() -> None:
    assert review_comment(_review(0, "")) == "The position is equal (+0.1)."
    full = _review(0, "Mistake", problem="It drops a pawn.", better="Better was d4.")
    assert review_comment(full) == (
        "Mistake. The position is equal (+0.1). It drops a pawn. Better was d4."
    )


def test_export_marks_weak_moves_skips_unreviewed_ones_and_keeps_headers() -> None:
    board = chess.Board()
    for san in ("e4", "e5", "Qh5"):
        board.push_san(san)
    reviews = {0: _review(0, "Best"), 2: _review(2, "Mistake", san="Qh5")}  # ply 1 unreviewed
    pgn = export_pgn(
        board,
        reviews,
        white="Alice",
        black="Bob",
        extra_headers={"FEN": "ignored", "Round": "3", "Result": "1/2-1/2"},
    )
    game = chess.pgn.read_game(__import__("io").StringIO(pgn))
    assert game is not None
    assert game.headers["Round"] == "3"
    assert game.headers["Result"] == "1/2-1/2"  # unfinished: taken from the source
    assert "FEN" not in game.headers  # the starting position is the standard one
    nodes = list(game.mainline())
    assert nodes[0].comments == ["Best. The position is equal (+0.1)."]
    assert nodes[1].comments == [] and not nodes[1].nags
    assert nodes[2].nags == {chess.pgn.NAG_MISTAKE}


def test_summary_counts_only_inaccuracies_mistakes_and_blunders() -> None:
    reviews = {
        0: _review(0, "Blunder"),
        1: _review(1, "Inaccuracy"),
        2: _review(2, "Best"),
        3: _review(3, "Inaccuracy"),
    }
    counts = summary(reviews)
    assert counts[chess.WHITE] == {"Inaccuracy": 0, "Mistake": 0, "Blunder": 1}
    assert counts[chess.BLACK] == {"Inaccuracy": 2, "Mistake": 0, "Blunder": 0}


# -- chat fact sheet ------------------------------------------------------------------ #
def test_context_lists_engine_lines_reviews_warnings_and_plans() -> None:
    board = chess.Board()
    board.push_san("e4")
    analysis = Analysis(
        fen=board.fen(),
        candidates=[
            CandidateLine(move_uci="e7e5", move_san="e5", score_cp=-20, pv=["g1f3"], rank=1),
            CandidateLine(move_uci="zz99", move_san=None, score_cp=-90, pv=[], rank=2),
        ],
    )
    review = _review(
        0,
        "Best",
        points=("Heading:", "+ Now: Takes the centre."),
        problem="Weakens d4.",
        better="Better was d4.",
        marks=(chess.E4,),
    )
    coaching = PositionCoaching(
        eval_text="",
        warnings=("Your e4 pawn is attacked.",),
        best_text="",
        plans=(),
        marks=(chess.E4,),
    )
    ctx = build_context(board, analysis, (review,), coaching, chess.WHITE)
    assert "Engine evaluation: the position is equal (+0.2)." in ctx.text
    assert "[E1] 1...e5 2.Nf3" in ctx.text
    assert "[E2] zz99" in ctx.text and "E2" not in ctx.squares  # unreadable move: no squares
    assert "Player's last move 1.e4 was rated Best" in ctx.text
    assert "About e4: Now: Takes the centre." in ctx.text
    assert "Heading:" not in ctx.text
    assert "About e4: Weakens d4." in ctx.text and "About e4: Better was d4." in ctx.text
    assert "Warning for the side to move: Your e4 pawn is attacked." in ctx.text
    assert ctx.squares["E1"] == (chess.E7, chess.E5)


def test_context_for_an_opponents_unrated_move_without_engine_lines() -> None:
    board = chess.Board()
    ctx = build_context(board, None, (_review(1, "", san="e5"),), None, chess.WHITE)
    assert "ENGINE LINES" not in ctx.text
    assert "Opponent's last move 1.e5 was rated unrated" in ctx.text


def test_context_says_so_when_nothing_was_computed() -> None:
    bare_kings = chess.Board("8/8/8/4k3/8/8/8/4K3 w - - 0 1")
    ctx = build_context(bare_kings, None, (), None, chess.WHITE)
    assert ctx.text.endswith("(no notable facts computed for this position)")


def test_cited_squares_are_unique_and_unknown_ids_ignored() -> None:
    ctx = ChatContext(text="", squares={"F1": (chess.E4, chess.D5), "F2": (chess.E4,)})
    assert cited_squares("See [F1], [F2] and [F9].", ctx) == (chess.E4, chess.D5)


# -- chat LLM call -------------------------------------------------------------------- #
class _Completions:
    def __init__(self, reply: Any) -> None:
        self.reply = reply
        self.messages: list[dict[str, str]] = []

    def create(self, *, model: str, messages: list[dict[str, str]]) -> Any:
        self.messages = messages
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


def _resp(content: str | None) -> Any:
    message = type("M", (), {"content": content})()
    choice = type("C", (), {"message": message})()
    return type("R", (), {"choices": [choice]})()


def _chat(monkeypatch: pytest.MonkeyPatch, reply: Any) -> tuple[PositionChat, _Completions]:
    completions = _Completions(reply)
    client = type("Client", (), {"chat": type("Chat", (), {"completions": completions})()})()
    monkeypatch.setattr(llm, "make_openai_client", lambda **_: client)
    return PositionChat(api_key="k", base_url="http://llm.test", model="m"), completions


def test_ask_sends_facts_recent_history_and_the_question(monkeypatch) -> None:
    chat, completions = _chat(monkeypatch, _resp("  Develop the knight [F1].  "))
    history = [("user", f"q{i}") for i in range(10)]
    answer = chat.ask(ChatContext(text="[F1] fact"), history, "What now?")
    assert answer == "Develop the knight [F1]."
    roles = [m["role"] for m in completions.messages]
    assert roles[:3] == ["system", "user", "assistant"]
    assert len(completions.messages) == 3 + 8 + 1  # only the last 8 history turns
    assert completions.messages[-1] == {"role": "user", "content": "What now?"}


@pytest.mark.parametrize(
    ("reply", "message"),
    [
        (RuntimeError("timeout"), "LLM request failed: timeout"),
        (_resp(None), "empty answer"),
        (type("R", (), {"choices": []})(), "empty answer"),
    ],
    ids=["transport", "no-content", "no-choices"],
)
def test_ask_reports_failures(monkeypatch, reply: Any, message: str) -> None:
    chat, _ = _chat(monkeypatch, reply)
    with pytest.raises(ChatError, match=message):
        chat.ask(ChatContext(text=""), [], "Why?")
