"""One local game session: owns the v2 ``GameController`` and drives it.

The Pygame app polled the controller every frame (start the tutor's move, coach
the side to move, sync Lichess). :meth:`Session.tick` does exactly that from an
asyncio task, and :meth:`Session.snapshot` publishes the view-model so the
WebSocket can push it when it changes.

All controller access happens on the event-loop thread (endpoints are ``async``
and never await while holding it), mirroring the Pygame main thread. The
controller's own worker threads run the network calls, as in v2.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import dataclass

import chess
from chess_tutor.config import Settings, load_settings
from chess_tutor.engine.chess_api import ChessApiProvider
from chess_tutor.engine.hybrid import HybridEngine
from chess_tutor.explain.chat import PositionChat
from chess_tutor.explain.pgn import load_pgn
from chess_tutor.explain.review import MoveReview, review_move
from chess_tutor.game.controller import GameController
from chess_tutor.lichess import LichessClient, LichessGame

from .schemas import StateJSON, build_state

# Same pause the Pygame app used so the player sees their move land first.
TUTOR_MOVE_DELAY_S = 0.35

LichessFactory = Callable[[chess.Color], LichessGame]


@dataclass(frozen=True)
class Services:
    """Long-lived collaborators shared by every game in the session."""

    engine: HybridEngine
    chat: PositionChat | None = None
    lichess_factory: LichessFactory | None = None
    # Sent with puzzle requests: Lichess gives authenticated clients a larger limit.
    lichess_token: str | None = None


def lichess_factory(settings: Settings) -> LichessFactory | None:
    """Same as v2's ``gui.app._lichess_factory``: ``None`` plays the local engine."""
    if not settings.use_lichess:
        return None
    client = LichessClient(settings.lichess_token or "")

    def make(human_color: chess.Color) -> LichessGame:
        return LichessGame(
            client,
            bot=settings.lichess_bot,
            human_color=human_color,
            clock_limit_s=settings.lichess_clock_minutes * 60,
            increment_s=settings.lichess_increment,
        )

    return make


def services_from_settings(settings: Settings | None = None) -> Services:
    """Build the real engine, chat and Lichess factory, as v2's ``gui.app.main`` does."""
    settings = settings or load_settings()
    provider = ChessApiProvider(settings.chess_api_ws_url)
    return Services(
        engine=HybridEngine.from_settings(settings, provider),
        chat=PositionChat.from_settings(settings),
        lichess_factory=lichess_factory(settings),
        lichess_token=settings.lichess_token,
    )


class Session:
    """The single game shown in the browser (this is a local, one-player app)."""

    def __init__(self, services: Services, *, tutor_delay_s: float = TUTOR_MOVE_DELAY_S) -> None:
        self._services = services
        self.lichess_token = services.lichess_token
        self._tutor_delay_s = tutor_delay_s
        self._tutor_due: float | None = None
        self._version = 0
        self._last_json = ""
        self.controller = self._new_controller()

    # -- building games ------------------------------------------------------ #
    def _new_controller(
        self,
        *,
        board: chess.Board | None = None,
        headers: dict[str, str] | None = None,
        human_color: chess.Color = chess.WHITE,
    ) -> GameController:
        factory = self._services.lichess_factory
        lichess = factory(human_color) if factory is not None and headers is None else None
        return GameController(
            self._services.engine,
            human_color=human_color,
            board=board,
            lichess=lichess,
            chat=self._services.chat,
            analysis_headers=headers,
        )

    def _replace(self, controller: GameController) -> None:
        self.controller.close(wait=False)
        self.controller = controller
        self._tutor_due = None

    def new_game(self, human_color: chess.Color = chess.WHITE) -> None:
        """Start over (resigns / aborts a live Lichess game, like v2's N key)."""
        self._replace(self._new_controller(human_color=human_color))

    def import_pgn(self, text: str) -> None:
        """Review an imported game (raises ``PgnError`` for unreadable input)."""
        board, headers = load_pgn(text)
        self._replace(self._new_controller(board=board, headers=headers))

    def review_hypothetical(self, board: chess.Board, move: chess.Move) -> MoveReview:
        """Review a move outside the game (blocking: call from a worker thread).

        Same recipe as the controller's move reviews; without the engine it falls
        back to board facts only.
        """
        engine = self._services.engine
        after = board.copy(stack=False)
        after.push(move)
        try:
            before_a = engine.analyse(board.fen())
            after_a = None if after.is_game_over() else engine.analyse(after.fen())
        except Exception:  # noqa: BLE001 - degrade to board facts, like v2 reviews
            before_a = after_a = None
        return review_move(board, move, before_a, after_a, ply=len(board.move_stack))

    def close(self) -> None:
        self.controller.close(wait=True)

    # -- the per-frame work of v2's render loop --------------------------------- #
    def tick(self, now: float | None = None) -> None:
        now = time.monotonic() if now is None else now
        c = self.controller
        c.poll_lichess()
        if c.should_start_tutor_turn:
            if self._tutor_due is None:
                self._tutor_due = now + self._tutor_delay_s
            elif now >= self._tutor_due:
                self._tutor_due = None
                c.start_tutor_turn()
        else:
            self._tutor_due = None
        if c.should_coach_side_to_move:
            c.coach_side_to_move()

    # -- publishing ------------------------------------------------------------ #
    def snapshot(self) -> StateJSON:
        return build_state(self.controller)

    def poll_changes(self) -> tuple[int, StateJSON]:
        """Current ``(version, state)``; the version increases whenever it changes."""
        state = self.snapshot()
        encoded = json.dumps(state, sort_keys=True)
        if encoded != self._last_json:
            self._last_json = encoded
            self._version += 1
        return self._version, state
