"""Puzzles from the Lichess puzzle database (``/api/puzzle/next``).

No key is needed. Lichess asks API clients to send one request at a time and to
back off on HTTP 429, so callers share a lock (see ``app.py``) and a 429 is
reported to the UI as "wait a minute". Anonymous requests share a small
per-IP limit; with ``LICHESS_TOKEN`` set they are sent authenticated, which
Lichess limits per account instead (no token scope is needed).

``puzzle.fen`` is the position *after* the opponent's ``lastMove``, with the
solver to move; ``solution`` alternates solver, opponent, solver, ...
"""

from __future__ import annotations

from typing import Any, Literal, TypedDict, get_args

import httpx

PUZZLE_URL = "https://lichess.org/api/puzzle/next"

# Lichess theme keys offered in the picker ("mix" means any theme).
Theme = Literal[
    "mix",
    "opening",
    "middlegame",
    "endgame",
    "mateIn1",
    "mateIn2",
    "mateIn3",
    "fork",
    "pin",
    "skewer",
    "discoveredAttack",
    "hangingPiece",
    "sacrifice",
    "backRankMate",
    "promotion",
    "defensiveMove",
    "rookEndgame",
]
Difficulty = Literal["easiest", "easier", "normal", "harder", "hardest"]
THEMES: tuple[str, ...] = get_args(Theme)
DIFFICULTIES: tuple[str, ...] = get_args(Difficulty)


class PuzzleJSON(TypedDict):
    id: str
    fen: str
    solution: list[str]
    rating: int | None
    themes: list[str]
    lastMove: str | None
    url: str


class PuzzleError(RuntimeError):
    """Raised with a message that is safe to show in the UI."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def parse_puzzle(payload: Any) -> PuzzleJSON:
    """Turn a Lichess ``/api/puzzle/next`` response into the UI's shape."""
    try:
        data = payload["puzzle"]
        puzzle_id = str(data["id"])
        solution = [str(m) for m in data["solution"]]
        if not solution:
            raise ValueError("empty solution")
        rating = data.get("rating")
        last_move = data.get("lastMove")
        return {
            "id": puzzle_id,
            "fen": str(data["fen"]),
            "solution": solution,
            "rating": int(rating) if rating is not None else None,
            "themes": [str(t) for t in data.get("themes") or []],
            "lastMove": str(last_move) if last_move else None,
            "url": f"https://lichess.org/training/{puzzle_id}",
        }
    except (KeyError, TypeError, ValueError) as exc:
        raise PuzzleError("The puzzle service sent an unexpected response.") from exc


async def fetch_puzzle(
    client: httpx.AsyncClient,
    angle: Theme = "mix",
    difficulty: Difficulty = "normal",
    token: str | None = None,
) -> PuzzleJSON:
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        response = await client.get(
            PUZZLE_URL,
            params={"angle": angle, "difficulty": difficulty},
            headers=headers,
            timeout=15,
        )
    except httpx.HTTPError as exc:
        raise PuzzleError("Could not reach Lichess.") from exc
    if response.status_code == 429:
        hint = "" if token else " Setting LICHESS_TOKEN in .env raises the limit."
        raise PuzzleError(
            f"Lichess is limiting puzzle requests. Wait a minute and try again.{hint}", 429
        )
    if response.is_error:
        raise PuzzleError(f"Lichess answered with HTTP {response.status_code}.")
    try:
        payload = response.json()
    except ValueError as exc:
        raise PuzzleError("The puzzle service sent an unexpected response.") from exc
    return parse_puzzle(payload)
