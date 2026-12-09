"""Turn v2 objects into the JSON view-model the web UI renders.

Squares travel as names (``"e4"``) and colours as ``"white"``/``"black"``. The
TypeScript mirror of these shapes lives in ``web/src/api/types.ts``; keep the two
in step.

The server sends everything the panel *could* show. Choices that are purely
presentational (active tab, details expanded, hint shown, board flipped) stay in
the browser, the way the Pygame app kept them on the window object.
"""

from __future__ import annotations

from typing import Literal, TypedDict

import chess
from chess_tutor.engine.teaching import ComparisonRow
from chess_tutor.explain.imbalances import Fact, extract, plan_ideas
from chess_tutor.explain.pgn import summary
from chess_tutor.explain.review import Arrow, MoveReview, PositionCoaching, eval_words
from chess_tutor.game.controller import GameController
from chess_tutor.game.view import current_coaching, view_eval, view_rows

ColorName = Literal["white", "black"]


# Functional syntax because "from" is a Python keyword.
ArrowJSON = TypedDict("ArrowJSON", {"from": str, "to": str, "kind": str})


class ReviewJSON(TypedDict):
    ply: int
    color: ColorName
    side: str
    uci: str
    san: str
    number: str
    label: str
    title: str
    evalText: str
    points: list[str]
    problem: str
    better: str
    arrows: list[ArrowJSON]
    marks: list[str]
    terms: list[str]
    winDrop: float | None


class CoachingJSON(TypedDict):
    evalText: str
    warnings: list[str]
    bestText: str
    plans: list[str]
    arrows: list[ArrowJSON]
    marks: list[str]
    terms: list[str]


class FactJSON(TypedDict):
    category: str
    text: str
    goodFor: ColorName | None
    squares: list[str]
    terms: list[str]


class PlanJSON(TypedDict):
    text: str
    squares: list[str]


class RowJSON(TypedDict):
    rank: int
    move: str
    uci: str
    score: str
    lossCp: int
    isBest: bool
    isChosen: bool
    pv: str
    pvSan: str
    comment: str


class MoveJSON(TypedDict):
    ply: int
    san: str
    uci: str
    piece: str
    color: ColorName
    label: str


class SideSummaryJSON(TypedDict):
    side: str
    inaccuracies: int
    mistakes: int
    blunders: int


class SummaryJSON(TypedDict):
    reviewed: int
    total: int
    white: SideSummaryJSON
    black: SideSummaryJSON
    turningPoints: list[ReviewJSON]


class ChatMessageJSON(TypedDict):
    role: str
    text: str


class ClocksJSON(TypedDict):
    you: str
    opponent: str


class EvalJSON(TypedDict):
    cp: int | None
    mate: int | None
    words: str


class StateJSON(TypedDict):
    # Board being shown (may be an earlier position while browsing).
    fen: str
    turn: ColorName
    lastMove: str | None
    viewPly: int
    totalPly: int
    atLatest: bool
    checkSquare: str | None
    # Game.
    humanColor: ColorName
    opponent: str
    analysisMode: bool
    headers: dict[str, str]
    isHumanTurn: bool
    canPlayFromHere: bool
    gameOver: bool
    status: str
    thinking: bool
    headline: str
    narrative: str
    clocks: ClocksJSON | None
    # Explanations.
    eval: EvalJSON
    review: ReviewJSON | None
    previousReview: ReviewJSON | None
    coaching: CoachingJSON | None
    facts: list[FactJSON]
    plans: dict[ColorName, list[PlanJSON]]
    rows: list[RowJSON]
    moves: list[MoveJSON]
    summary: SummaryJSON | None
    # Chat.
    chatEnabled: bool
    chat: list[ChatMessageJSON]
    chatMarks: list[str]
    chatBusy: bool


def color_name(color: chess.Color) -> ColorName:
    return "white" if color == chess.WHITE else "black"


def squares(items: tuple[chess.Square, ...] | list[chess.Square]) -> list[str]:
    return [chess.square_name(s) for s in items]


def arrow_json(arrow: Arrow) -> ArrowJSON:
    return {
        "from": chess.square_name(arrow.from_sq),
        "to": chess.square_name(arrow.to_sq),
        "kind": arrow.kind,
    }


def review_json(review: MoveReview, side: str) -> ReviewJSON:
    return {
        "ply": review.ply,
        "color": color_name(review.color),
        "side": side,
        "uci": review.move_uci,
        "san": review.san,
        "number": review.number,
        "label": review.label,
        "title": review.title,
        "evalText": review.eval_text,
        "points": list(review.points),
        "problem": review.problem,
        "better": review.better,
        "arrows": [arrow_json(a) for a in review.arrows],
        "marks": squares(review.marks),
        "terms": list(review.terms),
        "winDrop": review.win_drop,
    }


def coaching_json(coaching: PositionCoaching) -> CoachingJSON:
    return {
        "evalText": coaching.eval_text,
        "warnings": list(coaching.warnings),
        "bestText": coaching.best_text,
        "plans": list(coaching.plans),
        "arrows": [arrow_json(a) for a in coaching.arrows],
        "marks": squares(coaching.marks),
        "terms": list(coaching.terms),
    }


def fact_json(fact: Fact) -> FactJSON:
    return {
        "category": fact.category,
        "text": fact.text,
        "goodFor": None if fact.good_for is None else color_name(fact.good_for),
        "squares": squares(fact.squares),
        "terms": list(fact.terms),
    }


def row_json(row: ComparisonRow) -> RowJSON:
    return {
        "rank": row.rank,
        "move": row.move,
        "uci": row.move_uci,
        "score": row.score,
        "lossCp": row.loss_cp,
        "isBest": row.is_best,
        "isChosen": row.is_chosen,
        "pv": row.pv,
        "pvSan": row.pv_san,
        "comment": row.comment,
    }


def _moves(controller: GameController, reviews: dict[int, MoveReview]) -> list[MoveJSON]:
    board = controller.board.root()
    out: list[MoveJSON] = []
    for ply, move in enumerate(controller.board.move_stack):
        piece = board.piece_at(move.from_square)
        review = reviews.get(ply)
        out.append(
            {
                "ply": ply,
                "san": board.san(move),
                "uci": move.uci(),
                "piece": piece.symbol().lower() if piece else "",
                "color": color_name(board.turn),
                "label": review.label if review else "",
            }
        )
        board.push(move)
    return out


def _summary(controller: GameController, reviews: dict[int, MoveReview]) -> SummaryJSON:
    counts = summary(reviews)

    def side(color: chess.Color) -> SideSummaryJSON:
        ct = counts[color]
        return {
            "side": controller.side_name(color),
            "inaccuracies": ct["Inaccuracy"],
            "mistakes": ct["Mistake"],
            "blunders": ct["Blunder"],
        }

    worst = sorted(
        (r for r in reviews.values() if r.label in ("Mistake", "Blunder")),
        key=lambda r: -(r.win_drop or 0),
    )[:4]
    return {
        "reviewed": len(reviews),
        "total": len(controller.board.move_stack),
        "white": side(chess.WHITE),
        "black": side(chess.BLACK),
        "turningPoints": [review_json(r, controller.side_name(r.color)) for r in worst],
    }


def _result_words(board: chess.Board) -> str:
    """Words for a finished position, which never gets an engine eval."""
    outcome = board.outcome()
    if outcome is None:
        return ""
    if outcome.winner is None:
        return f"Draw ({outcome.termination.name.replace('_', ' ').lower()})"
    # Standard chess without draw claims only has a winner after checkmate.
    winner = "White" if outcome.winner == chess.WHITE else "Black"
    return f"{winner} wins by checkmate"


def build_state(controller: GameController, *, now: float | None = None) -> StateJSON:
    """Snapshot everything the UI needs for the position currently shown."""
    state = controller.state
    board = controller.view_board
    v = controller.view_len
    reviews = controller.reviews_snapshot()

    review = reviews.get(v - 1) if v else None
    previous = reviews.get(v - 2) if v >= 2 else None
    coaching = current_coaching(controller, state)

    facts = extract(board)
    plans: dict[ColorName, list[PlanJSON]] = {
        color_name(c): [
            {"text": t, "squares": squares(sq)} for t, sq in plan_ideas(board, facts, c)
        ]
        for c in chess.COLORS
    }

    cp, mate = view_eval(controller, state)
    if mate is not None:
        words = f"{'White' if mate > 0 else 'Black'} has a forced mate in {abs(mate)}"
    elif cp is not None:
        words = eval_words(cp)
    else:
        words = _result_words(board)

    last_move = board.move_stack[-1].uci() if board.move_stack else None
    king = board.king(board.turn) if board.is_check() else None
    clocks = controller.clock_texts(now)
    same_chat = state.chat_fen == board.fen()

    return {
        "fen": board.fen(),
        "turn": color_name(board.turn),
        "lastMove": last_move,
        "viewPly": v,
        "totalPly": len(controller.board.move_stack),
        "atLatest": controller.at_latest,
        "checkSquare": chess.square_name(king) if king is not None else None,
        "humanColor": color_name(controller.human_color),
        "opponent": controller.opponent_name,
        "analysisMode": controller.analysis_mode,
        "headers": dict(controller.headers),
        "isHumanTurn": controller.is_human_turn,
        "canPlayFromHere": controller.can_play_from_here,
        "gameOver": state.game_over,
        "status": state.status,
        "thinking": state.thinking,
        "headline": state.headline,
        "narrative": state.narrative,
        "clocks": {"you": clocks[0], "opponent": clocks[1]} if clocks else None,
        "eval": {"cp": cp, "mate": mate, "words": words},
        "review": review_json(review, controller.side_name(review.color)) if review else None,
        "previousReview": (
            review_json(previous, controller.side_name(previous.color)) if previous else None
        ),
        "coaching": (
            coaching_json(coaching) if coaching is not None and controller.is_human_turn else None
        ),
        "facts": [fact_json(f) for f in facts],
        "plans": plans,
        "rows": [row_json(r) for r in view_rows(controller, state)],
        "moves": _moves(controller, reviews),
        "summary": _summary(controller, reviews) if controller.analysis_mode else None,
        "chatEnabled": controller.chat_client is not None,
        "chat": [{"role": r, "text": t} for r, t in state.chat] if same_chat else [],
        "chatMarks": squares(state.chat_marks) if same_chat else [],
        "chatBusy": state.chat_busy,
    }
