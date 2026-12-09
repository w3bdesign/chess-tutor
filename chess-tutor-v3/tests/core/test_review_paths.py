"""Move reviews and side-to-move coaching across their branches, on small real positions
with hand-written engine lines. Offline and deterministic."""

from __future__ import annotations

import chess
import pytest
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor.explain.review import (
    MATE_CP,
    _line_text,
    _material_words,
    classify,
    coach_position,
    eval_words,
    line_cp,
    move_facts,
    resolve_line,
    review_move,
    settle,
)

START = chess.STARTING_FEN


def line(uci: str, cp: int | None = 0, *, mate: int | None = None, pv: list[str] | None = None):
    return CandidateLine(move_uci=uci, move_san=None, score_cp=cp, mate=mate, pv=pv or [], rank=1)


def an(fen: str, *lines: CandidateLine) -> Analysis:
    return Analysis(fen=fen, candidates=list(lines))


def review(fen: str, uci: str, before: Analysis | None = None, after: Analysis | None = None):
    return review_move(chess.Board(fen), chess.Move.from_uci(uci), before, after)


# -- small pure helpers --------------------------------------------------------------- #
def test_line_cp_puts_mates_beyond_any_evaluation() -> None:
    assert line_cp(line("e2e4", None, mate=3)) == MATE_CP - 3
    assert line_cp(line("e2e4", None, mate=-2)) == -MATE_CP + 2
    assert line_cp(line("e2e4", None, mate=0)) == -MATE_CP  # already mated


@pytest.mark.parametrize(
    ("drop", "label"),
    [(35, "Blunder"), (25, "Mistake"), (12, "Inaccuracy"), (5, "Good"), (1, "Excellent")],
)
def test_classify_by_lost_winning_chances(drop: float, label: str) -> None:
    assert classify(drop) == label


@pytest.mark.parametrize(
    ("cp", "words"),
    [
        (60, "White is slightly better (+0.6)"),
        (-150, "Black is better (-1.5)"),
        (400, "White is clearly better (+4.0)"),
        (-900, "Black is winning (-9.0)"),
    ],
)
def test_eval_words_scale(cp: int, words: str) -> None:
    assert eval_words(cp) == words


@pytest.mark.parametrize(
    ("n", "words"),
    [
        (-1, "a pawn"),
        (2, "two pawns' worth of material"),
        (3, "a piece's worth of material (3)"),
        (-9, "material worth 9 pawns"),
    ],
)
def test_material_words(n: int, words: str) -> None:
    assert _material_words(n) == words


def test_line_text_numbers_a_line_that_starts_with_black() -> None:
    board = chess.Board()
    board.push_san("e4")
    assert _line_text(board, ["e5", "Nf3", "Nc6"]) == "1...e5 2.Nf3 Nc6"


def test_lines_stop_at_unreadable_or_illegal_moves() -> None:
    board = chess.Board()
    assert resolve_line(board, ["e2e4", "zz"], chess.WHITE)[1] == ["e4"]
    assert resolve_line(board, ["e2e4", "e2e4"], chess.WHITE)[1] == ["e4"]  # 2nd is illegal
    assert resolve_line(board, ["e2e4", "e7e5", "zz"], chess.WHITE)[1] == ["e4", "e5"]
    assert settle(board, ["zz"])[1] == []
    assert settle(board, ["e2e4"])[1] == []  # not a capture: nothing to settle


# -- what a move does ----------------------------------------------------------------- #
def _points(fen: str, uci: str) -> list[str]:
    return move_facts(chess.Board(fen), chess.Move.from_uci(uci)).points


def test_move_facts_describe_special_moves() -> None:
    castle = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"
    assert any(p.startswith("Castles kingside") for p in _points(castle, "e1g1"))
    assert any(p.startswith("Castles queenside") for p in _points(castle, "e1c1"))
    assert "Captures a pawn en passant." in _points("4k3/8/8/3Pp3/8/8/8/4K3 w - e6 0 1", "d5e6")
    assert "Promotes to a queen!" in _points("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7a8q")
    assert "Gives check." in _points("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1a8")


def test_move_facts_spot_forks_and_pins() -> None:
    royal_fork = _points("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 20", "b5c7")
    assert "Forks: the knight attacks the rook on a8 and the king on e8." in royal_fork
    two_rooks = _points("7k/8/r3r3/8/4N3/8/8/4K3 w - - 0 20", "e4c5")
    assert any(p.startswith("Forks: the knight attacks the rook on") for p in two_rooks)
    pin = _points("4k3/4n3/8/8/8/8/8/1B2K3 w - - 0 20", "b1g6")
    assert not any("Pins" in p for p in pin)  # g6 doesn't line up with the king
    real_pin = _points("4k3/8/2n5/8/8/8/8/4KB2 w - - 0 20", "f1b5")
    assert any(p.startswith("Pins the knight on c6") for p in real_pin)


def test_a_move_from_an_empty_square_has_no_facts() -> None:
    assert move_facts(chess.Board(), chess.Move.from_uci("e4e5")).points == []


# -- reviews -------------------------------------------------------------------------- #
QUEEN_TRAP = "3qk3/8/8/8/8/8/8/3QK3 w - - 0 1"


def test_a_hanging_queen_is_explained_with_the_line_and_the_better_move() -> None:
    before = an(QUEEN_TRAP, line("d1d2", 0, pv=["d1d2"]), line("d1d5", -900, pv=["d1d5", "d8d5"]))
    r = review(QUEEN_TRAP, "d1d5", before)
    assert r.label == "Blunder"
    assert r.problem == (
        "It loses material worth 9 pawns after 1...Qxd5 (the queen on d5 is left hanging)."
    )
    assert r.better.startswith("Better was 1.Qd2 (the position is equal (+0.0)).")
    assert {a.kind for a in r.arrows} >= {"played", "reply", "best"}


def test_a_move_that_allows_mate_says_so() -> None:
    after_board = chess.Board()
    after_board.push_san("f3")
    after = an(after_board.fen(), line("e7e5", None, mate=3, pv=["e7e5"]))
    r = review(START, "f2f3", an(START, line("e2e4", 30)), after)
    assert r.label == "Blunder"
    assert r.problem.startswith("It allows a forced mate in 3: 1...e5")


def test_mate_against_the_mover_comes_from_the_played_line_without_an_after_search() -> None:
    before = an(START, line("e2e4", 30), line("f2f3", None, mate=-2, pv=["f2f3", "e7e5"]))
    assert review(START, "f2f3", before).problem.startswith("It allows a forced mate in 2")


def test_a_weak_quiet_move_names_the_best_reply() -> None:
    before = an(START, line("e2e4", 100), line("a2a3", -150, pv=["a2a3", "e7e5"]))
    r = review(START, "a2a3", before)
    assert r.label in ("Mistake", "Blunder")
    assert r.problem == "The opponent's best reply is 1...e5."


def test_winning_capture_and_even_trade() -> None:
    free = "4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1"
    after_free = chess.Board(free)
    after_free.push_uci("d1d5")
    r = review(
        free,
        "d1d5",
        an(free, line("d1d5", 900)),
        an(after_free.fen(), line("e8e7", -900, pv=["e8e7"])),
    )
    assert r.label == "Best"
    assert "Wins material worth 9 pawns: 1...Ke7." in r.points

    trade = "3rk3/8/8/3q4/8/8/8/3QK3 w - - 0 1"
    after_trade = chess.Board(trade)
    after_trade.push_uci("d1d5")
    r = review(
        trade,
        "d1d5",
        an(trade, line("d1d5", 0)),
        an(after_trade.fen(), line("d8d5", 0, pv=["d8d5"])),
    )
    assert "An even trade." in r.points


def test_stalemating_move_is_scored_as_a_draw() -> None:
    fen = "k7/8/8/8/8/8/8/2Q1K3 w - - 0 1"
    r = review(fen, "c1c7", an(fen, line("c1c6", 2000)))
    assert r.eval_text == "the position is equal (+0.0)"
    assert r.label == "Blunder"


def test_without_any_engine_data_the_review_only_states_facts() -> None:
    r = review(START, "e2e4")
    assert r.label == "" and r.problem == "" and r.better == ""
    assert "Occupies the centre with a pawn on e4." in r.points


def test_the_engine_move_is_best_even_without_a_score() -> None:
    assert review(START, "e2e4", an(START, line("e2e4", None))).label == "Best"


def test_an_unanalysed_capture_reports_no_mid_exchange_changes() -> None:
    fen = "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1"
    r = review(fen, "e4d5")
    assert r.points == ("Captures the pawn on d5.", "Occupies the centre with a pawn on d5.")


def test_missing_a_forced_mate_is_called_out() -> None:
    scholar = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
    before = an(scholar, line("h5f7", None, mate=1), line("d2d3", 0, pv=["d2d3"]))
    r = review(scholar, "d2d3", before)
    assert r.points[0] == "Missed a forced mate in 1."


@pytest.mark.parametrize("best", ["zz99", "e2e5"], ids=["unreadable", "illegal"])
def test_a_broken_best_move_gives_no_better_line(best: str) -> None:
    before = an(START, line(best, 100), line("a2a3", -150, pv=["a2a3", "e7e5"]))
    assert review(START, "a2a3", before).better == ""


def test_late_moves_are_not_praised_for_development() -> None:
    late = "4k3/8/8/8/8/8/8/1N2K3 w - - 0 30"
    assert not any("Develops" in p for p in review(late, "b1c3").points)


# -- coaching the side to move -------------------------------------------------------- #
def test_coaching_warns_about_loose_pieces_and_check() -> None:
    fen = "4k3/8/8/8/1p6/2N5/8/r3K3 w - - 0 1"  # in check; knight attacked by a pawn
    c = coach_position(chess.Board(fen), None)
    assert c.warnings[0] == "You are in check."
    assert "Your knight on c3 is under attack (undefended)." in c.warnings
    defended = "4k3/8/8/8/1p6/2N5/3P4/4K3 w - - 0 1"
    assert (
        "Your knight on c3 is under attack (attacked by a cheaper piece)."
        in coach_position(chess.Board(defended), None).warnings
    )


def test_coaching_explains_the_engine_move_and_ignores_broken_ones() -> None:
    good = coach_position(chess.Board(), an(START, line("e2e4", 30, pv=["e2e4", "e7e5"])))
    assert good.best_text.startswith("Engine's move: 1.e4.")
    assert "Expected line: 1...e5." in good.best_text
    for broken in ("zz99", "e2e5"):
        assert coach_position(chess.Board(), an(START, line(broken, 30))).best_text == ""


def test_delivering_mate_is_labelled_checkmate() -> None:
    scholar = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
    r = review(scholar, "h5f7", an(scholar, line("h5f7", None, mate=1)))
    assert r.label == "Checkmate"
    assert "Checkmate!" in r.points


def test_an_unreadable_reply_line_does_not_crash_the_review() -> None:
    """Regression: a garbled engine line used to raise InvalidMoveError."""
    before = an(START, line("e2e4", 100), line("a2a3", -150, pv=["a2a3", "zz99"]))
    r = review(START, "a2a3", before)
    assert r.label in ("Mistake", "Blunder")
    assert r.problem == ""
    assert "reply" not in {a.kind for a in r.arrows}


def test_better_move_without_a_playable_line_is_still_named() -> None:
    before = an(
        START, line("e2e4", 100, pv=["e2e4", "e2e4"]), line("a2a3", -150, pv=["a2a3", "e7e5"])
    )
    better = review(START, "a2a3", before).better
    assert better.startswith("Better was 1.e4")
    assert "Line:" not in better


def test_material_is_counted_only_once_an_exchange_is_over() -> None:
    board = chess.Board("3rk3/8/8/3q4/8/8/8/3QK3 w - - 0 1")
    delta, sans, _ = resolve_line(board, ["d1d5", "d8d5", "e1e2"], chess.WHITE)
    assert sans == ["Qxd5", "Rxd5", "Ke2"]
    assert delta == 0  # queen for queen, measured after the recapture


def test_better_move_comes_with_its_line() -> None:
    before = an(
        START, line("e2e4", 100, pv=["e2e4", "e7e5"]), line("a2a3", -150, pv=["a2a3", "e7e5"])
    )
    assert review(START, "a2a3", before).better.endswith("Line: 1...e5.")
