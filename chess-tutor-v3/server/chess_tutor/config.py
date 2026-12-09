"""Environment-driven configuration for Chess Tutor.

All runtime knobs live here so the engine, teaching layer, and CLI share a
single source of truth. Values are read from environment variables (optionally
loaded from a local ``.env`` file via python-dotenv).
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

# Load .env if present; real environment variables always win.
load_dotenv()


def _get_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    """Resolved application settings."""

    # LLM (the brain), OpenAI-compatible
    openai_api_key: str | None
    openai_base_url: str
    openai_model: str

    # Chess engine analysis (the authority)
    chess_api_ws_url: str
    chess_api_depth: int

    # Analysis / guardrails
    multipv: int
    blunder_threshold_cp: int

    # Opponent: a Lichess bot (Maia) when a token is set, else the local engine.
    lichess_token: str | None = None
    lichess_bot: str = "maia5"
    lichess_clock_minutes: int = 30
    lichess_increment: int = 0

    # Authorization scheme for the OpenAI-compatible endpoint. Almost every
    # provider uses "Bearer"; some gateways expect another scheme (e.g. "Key").
    openai_auth_scheme: str = "Bearer"

    @property
    def use_lichess(self) -> bool:
        """True when a Lichess token is configured (play the Lichess bot)."""
        return bool(self.lichess_token)

    @property
    def has_llm(self) -> bool:
        """True when an LLM key is configured.

        When False, the engine degrades gracefully to pure engine play with
        template-based coaching, so the POC still runs without an LLM key.
        """
        return bool(self.openai_api_key)


def load_settings() -> Settings:
    """Build a :class:`Settings` instance from the current environment."""
    return Settings(
        openai_api_key=os.getenv("OPENAI_API_KEY") or None,
        # Default: Vercel AI Gateway (OpenAI-compatible). Any compatible provider works.
        openai_base_url=os.getenv("OPENAI_BASE_URL", "https://ai-gateway.vercel.sh/v1"),
        openai_model=os.getenv("OPENAI_MODEL", "google/gemini-4-neon"),
        chess_api_ws_url=os.getenv("CHESS_API_WS_URL", "wss://chess-api.com/v1"),
        chess_api_depth=_get_int("CHESS_API_DEPTH", 13),
        multipv=_get_int("MULTIPV", 3),
        blunder_threshold_cp=_get_int("BLUNDER_THRESHOLD_CP", 80),
        lichess_token=(os.getenv("LICHESS_TOKEN") or "").strip().strip("\"'") or None,
        lichess_bot=(os.getenv("LICHESS_BOT") or "").strip() or "maia5",
        lichess_clock_minutes=max(1, _get_int("LICHESS_CLOCK_MINUTES", 30)),
        lichess_increment=max(0, _get_int("LICHESS_INCREMENT", 0)),
        openai_auth_scheme=(os.getenv("OPENAI_AUTH_SCHEME") or "").strip() or "Bearer",
    )
