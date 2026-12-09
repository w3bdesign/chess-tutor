"""FastAPI app: REST actions + a WebSocket that pushes the game state.

Every action maps to an existing v2 ``GameController`` method (the keys of the
Pygame app). After an action the fresh state is returned, and the broadcaster
also pushes it to every open socket.
"""

from __future__ import annotations

import asyncio
import contextlib
import os
from collections.abc import AsyncGenerator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import chess
import httpx
from chess_tutor.explain.glossary import GLOSSARY
from chess_tutor.explain.pgn import PgnError
from fastapi import Body, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

from .puzzles import Difficulty, PuzzleError, PuzzleJSON, Theme, fetch_puzzle
from .schemas import ReviewJSON, StateJSON, review_json
from .session import Services, Session, services_from_settings

TICK_S = 0.1
WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

PROMOTIONS: dict[str, chess.PieceType] = {
    "q": chess.QUEEN,
    "r": chess.ROOK,
    "b": chess.BISHOP,
    "n": chess.KNIGHT,
}


# --------------------------------------------------------------------------- #
# request bodies
# --------------------------------------------------------------------------- #
Square = Annotated[str, Field(pattern=r"^[a-h][1-8]$")]


class MoveBody(BaseModel):
    from_: Square = Field(alias="from")
    to: Square
    promotion: Literal["q", "r", "b", "n"] | None = None


class ViewBody(BaseModel):
    ply: int | None = None
    delta: int | None = None

    @model_validator(mode="after")
    def _exactly_one(self) -> ViewBody:
        if (self.ply is None) == (self.delta is None):
            raise ValueError("send exactly one of 'ply' or 'delta'")
        return self


class NewGameBody(BaseModel):
    color: Literal["white", "black"] = "white"


class ChatBody(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


class ReviewBody(BaseModel):
    fen: str
    uci: str = Field(pattern=r"^[a-h][1-8][a-h][1-8][qrbn]?$")


# --------------------------------------------------------------------------- #
# app factory
# --------------------------------------------------------------------------- #
class Hub:
    """Open WebSockets plus the loop that ticks the session and pushes changes."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.sockets: set[WebSocket] = set()
        self._sent_version = 0

    async def push(self) -> None:
        version, state = self.session.poll_changes()
        if version == self._sent_version:
            return
        self._sent_version = version
        for ws in list(self.sockets):
            try:
                await ws.send_json(state)
            except Exception:  # noqa: BLE001 - a dead socket must not stop the others
                self.sockets.discard(ws)

    async def run(self) -> None:
        while True:
            try:
                self.session.tick()
                await self.push()
            except Exception as exc:  # noqa: BLE001 - keep serving; surface in logs
                print(f"[chess-tutor-v3] tick failed: {exc!r}")
            await asyncio.sleep(TICK_S)


def create_app(services_factory: Callable[[], Services] = services_from_settings) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        session = Session(services_factory())
        hub = Hub(session)
        app.state.hub = hub
        app.state.http = httpx.AsyncClient()
        app.state.puzzle_lock = asyncio.Lock()  # Lichess: one request at a time
        task = asyncio.create_task(hub.run())
        try:
            yield
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
            await app.state.http.aclose()
            session.close()

    app = FastAPI(title="Chess Tutor v3", lifespan=lifespan)

    def hub_of() -> Hub:
        return app.state.hub

    def session_of() -> Session:
        return hub_of().session

    async def respond() -> StateJSON:
        await hub_of().push()
        return session_of().snapshot()

    # -- game ---------------------------------------------------------------- #
    @app.get("/api/state")
    async def get_state() -> StateJSON:
        return session_of().snapshot()

    @app.get("/api/legal/{square}")
    async def legal(square: Square) -> list[str]:
        c = session_of().controller
        if not c.is_human_turn:
            return []
        return sorted({chess.square_name(s) for s in c.legal_targets(chess.parse_square(square))})

    @app.post("/api/move")
    async def move(body: MoveBody) -> StateJSON:
        c = session_of().controller
        promo = PROMOTIONS[body.promotion] if body.promotion else None
        ok = c.try_player_move(chess.parse_square(body.from_), chess.parse_square(body.to), promo)
        if not ok:
            raise HTTPException(status_code=409, detail="That move is not possible right now.")
        return await respond()

    @app.post("/api/whatif")
    async def what_if(body: MoveBody) -> StateJSON:
        session_of().controller.explain_why_not(
            chess.parse_square(body.from_), chess.parse_square(body.to)
        )
        return await respond()

    @app.post("/api/view")
    async def view(body: ViewBody) -> StateJSON:
        c = session_of().controller
        if body.ply is not None:
            c.set_view(body.ply)
        else:
            c.step_view(body.delta or 0)
        return await respond()

    @app.post("/api/play-from-here")
    async def play_from_here() -> StateJSON:
        session_of().controller.play_from_here()
        return await respond()

    @app.post("/api/new")
    async def new_game(body: NewGameBody | None = None) -> StateJSON:
        color = chess.BLACK if body is not None and body.color == "black" else chess.WHITE
        session_of().new_game(color)
        return await respond()

    @app.post("/api/pgn/import")
    async def import_pgn(text: Annotated[str, Body(media_type="text/plain")]) -> StateJSON:
        try:
            session_of().import_pgn(text)
        except PgnError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return await respond()

    @app.get("/api/pgn/export", response_class=PlainTextResponse)
    async def export_pgn() -> str:
        return session_of().controller.export_pgn_text()

    @app.post("/api/chat")
    async def chat(body: ChatBody) -> StateJSON:
        c = session_of().controller
        if c.chat_client is None:
            raise HTTPException(status_code=503, detail="Chat needs OPENAI_API_KEY in .env.")
        c.ask_chat(body.question)
        return await respond()

    @app.get("/api/glossary")
    async def glossary() -> dict[str, str]:
        return GLOSSARY

    # -- stateless review (used by the Puzzles page) -------------------------- #
    @app.post("/api/review")
    async def review(body: ReviewBody) -> ReviewJSON:
        try:
            board = chess.Board(body.fen)
            move = chess.Move.from_uci(body.uci)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Invalid position or move.") from exc
        if move not in board.legal_moves:
            raise HTTPException(status_code=422, detail="Illegal move.")
        session = session_of()

        def run() -> ReviewJSON:
            return review_json(session.review_hypothetical(board, move), "You")

        return await asyncio.to_thread(run)

    # -- puzzles --------------------------------------------------------------- #
    @app.get("/api/puzzle")
    async def puzzle(
        angle: Annotated[Theme, Query()] = "mix",
        difficulty: Annotated[Difficulty, Query()] = "normal",
    ) -> PuzzleJSON:
        try:
            async with app.state.puzzle_lock:
                return await fetch_puzzle(
                    app.state.http, angle, difficulty, session_of().lichess_token
                )
        except PuzzleError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    # -- live state -------------------------------------------------------------- #
    @app.websocket("/api/ws")
    async def ws(websocket: WebSocket) -> None:
        await websocket.accept()
        hub = hub_of()
        hub.sockets.add(websocket)
        try:
            await websocket.send_json(hub.session.snapshot())
            while True:
                await websocket.receive_text()  # keep-alive; actions use REST
        except WebSocketDisconnect:
            pass
        finally:
            hub.sockets.discard(websocket)

    # -- built front-end (production) ------------------------------------------- #
    if WEB_DIST.is_dir():
        app.mount("/assets", StaticFiles(directory=WEB_DIST / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def spa(path: str) -> FileResponse:
            file = WEB_DIST / path
            if path and file.is_file() and WEB_DIST in file.resolve().parents:
                return FileResponse(file)
            return FileResponse(WEB_DIST / "index.html")

    return app


def main() -> None:  # pragma: no cover - process entry point (starts uvicorn)
    """``chess-tutor-v3``: serve the API and the built web UI on one port."""
    import uvicorn

    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    print(f"Chess Tutor v3 on http://{host}:{port}")
    uvicorn.run(create_app(), host=host, port=port)


if __name__ == "__main__":
    main()
