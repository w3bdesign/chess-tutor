"""RapidAPI "Chess Puzzles" proxy (port of v1's ``api/chess-puzzle.js``).

The key stays on the server (v1's dev mode shipped it to the browser as
``VITE_RAPID_API_KEY``). Query parameters match v1's development request.
"""

from __future__ import annotations

import os
from typing import Any, TypedDict

import httpx

PUZZLE_URL = "https://chess-puzzles.p.rapidapi.com/"
PUZZLE_HOST = "chess-puzzles.p.rapidapi.com"
PUZZLE_PARAMS = {
    "themes": '["middlegame","advantage"]',
    "rating": "1500",
    "themesType": "ALL",
    "playerMoves": "4",
    "count": "1",
}


class PuzzleJSON(TypedDict):
    id: str
    fen: str
    solution: list[str]
    rating: int | None
    themes: list[str]


class PuzzleError(RuntimeError):
    """Raised with a message that is safe to show in the UI."""


def parse_puzzle(payload: Any) -> PuzzleJSON:
    """Pick the first puzzle out of a RapidAPI response."""
    try:
        data = payload["puzzles"][0]
        return {
            "id": str(data["puzzleid"]),
            "fen": str(data["fen"]),
            "solution": [str(m) for m in data["moves"]],
            "rating": int(data["rating"]) if data.get("rating") is not None else None,
            "themes": [str(t) for t in data.get("themes") or []],
        }
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise PuzzleError("The puzzle service sent an unexpected response.") from exc


async def fetch_puzzle(client: httpx.AsyncClient, api_key: str | None = None) -> PuzzleJSON:
    key = api_key if api_key is not None else os.getenv("RAPID_API_KEY")
    if not key:
        raise PuzzleError("Puzzles need RAPID_API_KEY in .env (RapidAPI 'Chess Puzzles').")
    try:
        response = await client.get(
            PUZZLE_URL,
            params=PUZZLE_PARAMS,
            headers={"x-rapidapi-key": key, "x-rapidapi-host": PUZZLE_HOST},
            timeout=15,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise PuzzleError("Could not reach the puzzle service.") from exc
    return parse_puzzle(response.json())
