"""GameController branches: guards, failures and stale results from background work.

Worker methods are called directly (no threads) where a race has to be staged;
the fake engine can fail on demand or change the board mid-analysis.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import replace
from typing import cast

import chess
import chess_tutor.game.controller as controller_module
import pytest
from chess_tutor.engine.hybrid import HybridEngine
from chess_tutor.engine.models import Analysis, CandidateLine
from chess_tutor.engine.provider import AnalysisError, AnalysisProvider
from chess_tutor.explain.chat import ChatError, PositionChat
from chess_tutor.game.controller import GameController, _white_perspective_eval
from chess_tutor.lichess import LichessGame
from chess_tutor.lichess.client import LichessError
from chess_tutor.lichess.session import GameSnapshot


class Provider(AnalysisProvider):
    """Ranks legal moves alphabetically; ``fail`` raises, ``hook`` runs first, ``cp`` scores."""

    def __init__(
        self,
        *,
        fail: bool = False,
        hook: Callable[[str], None] | None = None,
        cp: Callable[[str], int] = lambda fen: 20,
    ) -> None:
        self.fail = fail
        self.hook = hook
        self.cp = cp
        self.calls: list[str] = []

    def analyse(self, fen: str, *, multipv: int, depth: int) -> Analysis:
        self.calls.append(fen)
        if self.hook:
            self.hook(fen)
        if self.fail:
            raise AnalysisError("chess-api.com unreachable")
        board = chess.Board(fen)
        moves = sorted(board.legal_moves, key=lambda m: m.uci())[:multipv]
        lines = [
            CandidateLine(
                move_uci=m.uci(),
                move_san=board.san(m),
                score_cp=self.cp(fen) - 10 * i,
                pv=[m.uci()],
                rank=i + 1,
            )
            for i, m in enumerate(moves)
        ]
        return Analysis(fen=fen, candidates=lines, depth=10)


def ctrl(provider: Provider | None = None, **kw) -> GameController:
    return GameController(HybridEngine(provider or Provider()), **kw)


def after(*sans: str) -> chess.Board:
    board = chess.Board()
    for san in sans:
        board.push_san(san)
    return board


# -- small guards --------------------------------------------------------------------- #
def test_eval_of_an_unreadable_position_assumes_white_to_move() -> None:
    line = CandidateLine(move_uci="e2e4", move_san=None, score_cp=50, pv=[], rank=1)
    assert _white_perspective_eval(Analysis(fen="garbage", candidates=[line])) == (50, None)


def test_bulk_review_stops_once_analysis_mode_ends() -> None:
    provider = Provider()
    c = ctrl(provider, board=after("e4", "e5"))
    c._review_all()  # not an imported game: nothing to do
    assert provider.calls == [] and c.reviews_snapshot() == {}


def test_play_from_here_needs_an_earlier_position() -> None:
    c = ctrl(board=after("e4", "e5"))
    c.play_from_here()
    assert len(c.board.move_stack) == 2


def test_export_names_you_and_the_tutor() -> None:
    pgn = ctrl(board=after("e4")).export_pgn_text()
    assert '[White "You"]' in pgn and '[Black "Tutor"]' in pgn


def test_moves_are_refused_on_the_opponents_turn() -> None:
    c = ctrl(board=after("e4"))
    assert c.try_player_move(chess.E7, chess.E5) is False
    c.start_tutor_turn()  # it is the tutor's turn, so this starts the worker
    c.explain_why_not(chess.E7, chess.E5)  # busy / not your turn: ignored
    assert c.state.headline == ""


def test_a_promotion_without_a_piece_becomes_a_queen() -> None:
    c = ctrl(board=chess.Board("4k3/P7/8/8/8/8/8/4K3 w - - 0 1"))
    assert c.try_player_move(chess.A7, chess.A8) is True
    assert c.board.move_stack[-1].promotion == chess.QUEEN


def test_tutor_turn_is_not_started_on_your_turn() -> None:
    c = ctrl()
    c.start_tutor_turn()
    assert c._worker is None


def test_engine_failure_on_the_tutors_turn_is_shown() -> None:
    c = ctrl(Provider(fail=True), board=after("e4"))
    c._run_tutor_turn()
    assert c.state.status == "Engine error."
    assert c.state.narrative == "chess-api.com unreachable"


# -- coaching ------------------------------------------------------------------------- #
def test_no_second_coach_while_one_is_running() -> None:
    c = ctrl()
    release = threading.Event()
    c._coach_worker = threading.Thread(target=release.wait, daemon=True)
    c._coach_worker.start()
    try:
        assert c.should_coach_side_to_move is False
        c.coach_side_to_move()  # not due: no-op
    finally:
        release.set()


def test_failed_coaching_only_clears_the_thinking_flag() -> None:
    c = ctrl(Provider(fail=True))
    c._set_state(status="Coaching...", thinking=True)
    c._run_coach_side_to_move(c.board.fen())
    assert (c.state.status, c.state.thinking, c.state.coaching) == ("Your move.", False, None)


def test_failed_coaching_for_an_old_position_changes_nothing() -> None:
    c = ctrl(Provider(fail=True))
    c._set_state(status="Coaching...")
    c._run_coach_side_to_move(after("e4").fen())
    assert c.state.status == "Coaching..."


def test_coaching_is_dropped_if_you_moved_during_the_analysis() -> None:
    holder: list[GameController] = []

    def you_move(fen: str) -> None:
        holder[0].board.push_san("e4")

    c = ctrl(Provider(hook=you_move))
    holder.append(c)
    fen = c.board.fen()
    c._run_coach_side_to_move(fen)
    assert c.state.coaching is None


def test_coaching_is_dropped_if_you_moved_while_it_was_written(monkeypatch) -> None:
    c = ctrl()
    real = controller_module.coach_position

    def slow_coach(board, analysis):
        c.board.push_san("e4")
        return real(board, analysis)

    monkeypatch.setattr(controller_module, "coach_position", slow_coach)
    c._run_coach_side_to_move(c.board.fen())
    assert c.state.coaching is None


# -- reviews -------------------------------------------------------------------------- #
def test_review_is_skipped_after_close() -> None:
    c = ctrl(board=after("e4"))
    c.close()
    c._run_review(chess.Board(), chess.Move.from_uci("e2e4"), 0)
    assert c.review_for(0) is None


def test_an_explanation_bug_is_reported_not_raised(monkeypatch) -> None:
    def broken(*args, **kwargs):
        raise RuntimeError("template bug")

    monkeypatch.setattr(controller_module, "review_move", broken)
    c = ctrl(board=after("e4"))
    c._run_review(chess.Board(), chess.Move.from_uci("e2e4"), 0)
    assert c.state.narrative == "(Could not explain e2e4: template bug)"


def test_a_review_for_another_line_is_ignored() -> None:
    c = ctrl(board=after("d4"))
    c._run_review(chess.Board(), chess.Move.from_uci("e2e4"), 0)
    assert c.review_for(0) is None


# -- chat ----------------------------------------------------------------------------- #
class FakeChat:
    def __init__(self, answer: str | Exception) -> None:
        self.answer = answer

    def ask(self, context, history, question) -> str:
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def test_chat_ignores_empty_questions_no_client_and_a_busy_coach() -> None:
    assert ctrl().ask_chat("Why?") is None  # no chat client
    c = ctrl(chat=cast(PositionChat, FakeChat("ok")))
    c.ask_chat("   ")
    c._set_state(chat_busy=True)
    c.ask_chat("Why?")
    assert c.state.chat == ()


def test_chat_answers_from_facts_when_the_engine_fails() -> None:
    c = ctrl(Provider(fail=True))
    fen = c.board.fen()
    c._set_state(chat=(("user", "Plan?"),), chat_fen=fen, chat_busy=True)
    c._run_chat(cast(PositionChat, FakeChat("Develop [F1].")), fen, [], "Plan?")
    assert c.state.chat[-1] == ("assistant", "Develop [F1].")
    assert c.state.chat_busy is False


def test_chat_failure_is_shown_as_the_answer() -> None:
    c = ctrl()
    fen = c.board.fen()
    c._set_state(chat_fen=fen, chat_busy=True)
    c._run_chat(cast(PositionChat, FakeChat(ChatError("quota"))), fen, [], "Plan?")
    assert c.state.chat[-1] == ("assistant", "(Chat failed: quota)")


def test_a_chat_answer_for_an_old_position_is_dropped() -> None:
    c = ctrl()
    c._set_state(chat_fen="another position", chat_busy=True)
    c._run_chat(cast(PositionChat, FakeChat("late")), c.board.fen(), [], "Plan?")
    assert c.state.chat == () and c.state.chat_busy is False


# -- one shared analysis per position ------------------------------------------------- #
def _race(
    c: GameController, started: threading.Event
) -> tuple[threading.Thread, threading.Thread, list[Analysis | AnalysisError]]:
    fen = c.board.fen()
    results: list[Analysis | AnalysisError] = []

    def call() -> None:
        try:
            results.append(c._analyse(fen))
        except AnalysisError as exc:
            results.append(exc)

    owner = threading.Thread(target=call)
    owner.start()
    assert started.wait(5)
    waiter = threading.Thread(target=call)
    waiter.start()
    return owner, waiter, results


def test_a_second_request_waits_for_the_first_and_shares_its_result() -> None:
    started, release = threading.Event(), threading.Event()

    def block(fen: str) -> None:
        started.set()
        release.wait(5)

    provider = Provider(hook=block)
    c = ctrl(provider)
    owner, waiter, results = _race(c, started)
    release.set()
    owner.join(5)
    waiter.join(5)
    assert len(provider.calls) == 1
    assert len(results) == 2 and results[0] is results[1]


def test_if_the_first_request_fails_the_waiter_tries_itself() -> None:
    started, release = threading.Event(), threading.Event()
    provider = Provider()

    def fail_first(fen: str) -> None:
        if len(provider.calls) == 1:
            started.set()
            release.wait(5)
            raise AnalysisError("first attempt failed")

    provider.hook = fail_first
    c = ctrl(provider)
    owner, waiter, results = _race(c, started)
    release.set()
    owner.join(5)
    waiter.join(5)
    assert len(provider.calls) == 2
    assert any(isinstance(r, AnalysisError) for r in results)
    assert any(isinstance(r, Analysis) for r in results)


# -- "what if?" ----------------------------------------------------------------------- #
def test_what_if_a_pawn_reaches_the_last_rank_assumes_a_queen() -> None:
    c = ctrl(board=chess.Board("4k3/P7/8/8/8/8/8/4K3 w - - 0 1"))
    c._run_why_not("a7a8")
    assert c.state.headline == "What if a8=Q+?"


def test_what_if_reports_engine_errors() -> None:
    c = ctrl(Provider(fail=True))
    c._run_why_not("e2e4")
    assert c.state.status == "Engine error."


def test_what_if_a_bad_move_explains_the_problem_and_the_better_move() -> None:
    # Before the move White is +1.0; after it the opponent is +3.0: a clear blunder.
    start = chess.Board().fen()
    c = ctrl(Provider(cp=lambda fen: 100 if fen == start else 300))
    c._run_why_not("g2g4")
    narrative = c.state.narrative
    assert "Blunder" in narrative.splitlines()[0]
    assert "The opponent's best reply is" in narrative
    assert "Better was 1." in narrative
    assert "is not among the engine's top" not in narrative  # no "why not" comparison


# -- results -------------------------------------------------------------------------- #
def test_result_text() -> None:
    assert ctrl()._result_text() == ""
    assert ctrl(board=after("f3", "e5", "g4", "Qh4#"))._result_text() == "Black wins (Checkmate)."
    stalemate = chess.Board("k7/2Q5/8/8/8/8/8/4K3 b - - 0 1")
    assert ctrl(board=stalemate)._result_text() == "Draw (Stalemate)."


# -- Lichess sync --------------------------------------------------------------------- #
class Game:
    bot = "maia5"

    def __init__(self, snap: GameSnapshot, *, fail: bool = False) -> None:
        self.snap = snap
        self.fail = fail
        self.stopped = False
        self.sent: list[str] = []
        self.waits = 0

    def start(self) -> None:
        pass

    def snapshot(self) -> GameSnapshot:
        return self.snap

    def send_move(self, uci: str) -> None:
        if self.fail:
            raise LichessError("rejected")
        self.sent.append(uci)
        self.snap = replace(self.snap, moves=(*self.snap.moves, uci))

    def wait_for_move_count(self, count: int, timeout: float) -> GameSnapshot:
        self.waits += 1
        if self.waits > 2:
            self.stopped = True  # end the wait loop
        return self.snap

    def stop(self) -> None:
        self.stopped = True


def lichess(snap: GameSnapshot, *, human: chess.Color = chess.WHITE, board=None, fail=False):
    game = Game(snap, fail=fail)
    c = ctrl(human_color=human, board=board, lichess=cast(LichessGame, game))
    return c, game


LIVE = GameSnapshot(status="started", game_id="g1")


def test_no_lichess_turn_without_a_lichess_game() -> None:
    c = ctrl()
    c._run_lichess_turn()
    assert c.state.status == "Your move."


def test_a_move_that_ends_the_game_is_not_followed_by_waiting() -> None:
    board = after("f3", "e5", "g4")
    c, game = lichess(
        replace(LIVE, moves=tuple(m.uci() for m in board.move_stack)),
        human=chess.BLACK,
        board=board,
    )
    c.board.push_san("Qh4#")
    c._run_lichess_turn()
    assert game.sent == ["d8h4"] and game.waits == 0


def test_waiting_stops_when_the_game_is_stopped() -> None:
    c, game = lichess(LIVE)
    c.board.push_san("e4")
    c._run_lichess_turn()
    assert game.sent == ["e2e4"] and game.stopped


def test_waiting_ends_when_lichess_reports_the_game_over() -> None:
    c, game = lichess(replace(LIVE, moves=("e2e4",), status="resign", winner="white"))
    c.board.push_san("e4")
    c._run_lichess_turn()
    assert c.state.game_over and c.state.status == "Game over."


def test_an_illegal_move_from_lichess_is_reported() -> None:
    c, _ = lichess(LIVE)
    c._apply_lichess_moves(replace(LIVE, moves=("e2e5",)))
    assert c.state.status == "Board out of sync with Lichess."


def test_lichess_mate_by_the_bot_uses_the_local_result() -> None:
    board = after("f3", "e5", "g4")
    c, _ = lichess(LIVE, board=board)
    c._apply_lichess_moves(replace(LIVE, moves=("f2f3", "e7e5", "g2g4", "d8h4")))
    assert c.state.game_over and c.state.narrative == "Black wins (Checkmate)."


def test_nothing_is_applied_after_close() -> None:
    c, _ = lichess(LIVE)
    c.close(wait=False)
    c._apply_lichess_moves(replace(LIVE, moves=("e2e4",)))
    c._finish_from_lichess(replace(LIVE, status="resign"))
    assert c.board.move_stack == [] and not c.state.game_over


def test_poll_applies_final_moves_and_finishes_once() -> None:
    c, game = lichess(replace(LIVE, moves=("e2e4", "e7e5"), status="outoftime", winner="black"))
    c.board.push_san("e4")
    c.poll_lichess()  # applying the final move already marks the game over
    assert len(c.board.move_stack) == 2 and c.state.game_over
    assert c.state.narrative == "You ran out of time - maia5 won."


def test_poll_shows_connection_progress_then_whose_move_it_is() -> None:
    c, game = lichess(
        GameSnapshot(status="connecting", message="Challenge sent."), human=chess.BLACK
    )
    c.poll_lichess()
    assert c.state.status == "Connecting to Lichess (maia5)... Challenge sent."
    c.poll_lichess()  # same message: unchanged
    game.snap = LIVE
    c.poll_lichess()
    assert c.state.status == "maia5 to move."


def test_poll_finishes_an_over_game_without_new_moves() -> None:
    c, _ = lichess(GameSnapshot(status="aborted", game_id="g1"))
    c.poll_lichess()
    assert c.state.game_over


@pytest.mark.parametrize(
    ("human", "expected"), [(chess.WHITE, ("01:00", "00:30")), (chess.BLACK, ("00:30", "01:00"))]
)
def test_clocks_are_shown_from_your_side(human: chess.Color, expected: tuple[str, str]) -> None:
    snap = replace(LIVE, wtime_ms=60_000, btime_ms=30_000, received_at=0.0, status="created")
    c, _ = lichess(snap, human=human)
    assert c.clock_texts(now=0.0) == expected
    assert ctrl().clock_texts() is None


@pytest.mark.parametrize("wait", [True, False])
def test_close_stops_the_lichess_game(wait: bool) -> None:
    c, game = lichess(LIVE)
    c.close(wait=wait)
    if not wait:
        for t in threading.enumerate():
            if t is not threading.current_thread() and t.daemon:
                t.join(0.5)
    assert game.stopped


def test_browsing_an_unanalysed_position_has_no_evaluation() -> None:
    from chess_tutor.game.view import view_eval

    c = ctrl(board=after("e4", "e5"))
    c.set_view(1)
    assert view_eval(c, c.state) == (None, None)
