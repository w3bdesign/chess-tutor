"""Every imbalance the explainer can report, each triggered by a small position,
plus the plan ideas each one leads to for both sides."""

from __future__ import annotations

import chess
import pytest
from chess_tutor.explain.imbalances import extract, plan_ideas

POSITIONS = {
    "exchange:True": "4k1n1/8/8/8/8/8/8/R3K3 w - - 0 1",
    "bishop_pair:True": "4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1",
    "bad_bishop:True:light": "4k3/8/3p4/2pPp3/2P1Pp2/5P2/4B3/4K3 w - - 0 1",
    "bishop_vs_knight": "4k3/8/8/3n4/8/8/8/2B1K3 w - - 0 1",
    "doubled:True:e": "4k3/8/8/8/8/4P3/4P3/4K3 w - - 0 1",
    "backward:True:d3": "4k3/8/8/4p3/2P5/3P4/8/4K3 w - - 0 1",
    "islands:True": "4k3/8/8/8/8/8/P1P1P1P1/4K3 w - - 0 1",
    "semi_open:e:True": "4k3/8/8/4p3/8/8/3P4/4R1K1 w - - 0 1",
    "outpost_occupied:True:d5": "4k3/8/8/3N4/4P3/8/8/4K3 w - - 0 1",
    "uncastled:True:False": "rnbqkbnr/pppp1ppp/8/8/8/8/PPPP1PPP/RNBQKBNR w - - 0 9",
    "king_unsafe:True": "6k1/8/8/8/8/5n2/5q1r/6K1 w - - 0 1",
}


@pytest.mark.parametrize(("key", "fen"), POSITIONS.items(), ids=POSITIONS.keys())
def test_each_imbalance_is_detected(key: str, fen: str) -> None:
    assert key in {f.key for f in extract(chess.Board(fen))}


@pytest.mark.parametrize(("key", "fen"), POSITIONS.items(), ids=POSITIONS.keys())
def test_each_imbalance_gives_both_sides_a_plan_without_duplicates(key: str, fen: str) -> None:
    board = chess.Board(fen)
    facts = extract(board)
    for color in chess.COLORS:
        ideas = [text for text, _ in plan_ideas(board, facts, color)]
        assert len(ideas) == len(set(ideas)) <= 5


def _plans(fen: str, color: chess.Color) -> list[str]:
    board = chess.Board(fen)
    return [text for text, _ in plan_ideas(board, extract(board), color)]


def test_plans_name_the_concrete_squares() -> None:
    outpost = POSITIONS["outpost_occupied:True:d5"]
    assert "The enemy piece on d5 is a monster: consider trading it off." in _plans(
        outpost, chess.BLACK
    )
    assert "Bring a knight to the outpost on f5." in _plans(outpost, chess.WHITE)
    backward = POSITIONS["backward:True:d3"]
    assert any("Target the weak pawn on d3" in p for p in _plans(backward, chess.BLACK))
    assert any(
        p.startswith("Blockade the passed pawn on c4") for p in _plans(backward, chess.BLACK)
    )
    pair = POSITIONS["bishop_pair:True"]
    assert any(p.startswith("You have the bishop pair") for p in _plans(pair, chess.WHITE))
    bad = POSITIONS["bad_bishop:True:light"]
    assert "Your bad bishop: trade it, or move pawns off its colour." in _plans(bad, chess.WHITE)
    king = POSITIONS["king_unsafe:True"]
    assert any(p.startswith("Your king is exposed") for p in _plans(king, chess.WHITE))
    assert any(p.startswith("The enemy king is exposed") for p in _plans(king, chess.BLACK))
    centre = POSITIONS["uncastled:True:False"]
    assert "Get your king to safety (castle) soon." in _plans(centre, chess.WHITE)
    assert any(p.startswith("The enemy king is in the centre") for p in _plans(centre, chess.BLACK))
    rook_file = POSITIONS["semi_open:e:True"]
    assert any("open a-file" in p for p in _plans(rook_file, chess.WHITE))


def test_a_castled_king_is_not_called_uncastled() -> None:
    castled = chess.Board("rnbq1rk1/pppp1ppp/8/8/8/8/PPPP1PPP/RNBQ1RK1 w - - 0 9")
    assert not [f for f in extract(castled) if f.key.startswith("uncastled")]


# -- open files need rooks or queens (regression) ------------------------------------- #
def test_open_files_mean_nothing_without_rooks_or_queens() -> None:
    for fen in ("8/8/8/4k3/8/8/8/4K3 w - - 0 1", "4k3/8/8/8/8/8/8/4KB2 w - - 0 1"):
        assert not [f for f in extract(chess.Board(fen)) if f.category == "files"], fen


def test_only_the_side_with_a_rook_is_told_to_use_an_open_file() -> None:
    fen = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"
    assert any("rook on the open" in p for p in _plans(fen, chess.WHITE))
    assert not any("rook on the open" in p for p in _plans(fen, chess.BLACK))


# -- boards the app never builds, which the library must still survive ---------------- #
@pytest.mark.parametrize(
    "fen",
    [
        "8/8/8/8/8/8/4P3/8 w - - 0 1",  # no kings
        "4P3/8/8/8/8/8/8/k3K3 w - - 0 1",  # pawn on the last rank
        "6K1/8/8/8/8/8/8/k6q w - - 0 1",  # White king on its eighth rank, enemy queen on
    ],
    ids=["no-kings", "pawn-on-last-rank", "king-on-far-rank"],
)
def test_unusual_boards_do_not_crash(fen: str) -> None:
    board = chess.Board(fen)
    facts = extract(board)
    for color in chess.COLORS:
        plan_ideas(board, facts, color)
