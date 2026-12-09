# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Club chess players around 1600 Elo who want to understand why moves are good or bad, both their own and their opponent's, explained in plain English in the spirit of Jeremy Silman's *How to Reassess Your Chess*. They play a beatable, human-like opponent (Lichess Maia bots or the local engine), review imported games (PGN), and solve puzzles.

## Product Purpose

Chess Tutor explains every move. Each move gets a quality label (Best / Excellent / Good / Inaccuracy / Mistake / Blunder), what it does, the imbalances it changes, and, for weak moves, the punishing line and the better alternative. Arrows and highlighted squares on the board show what the text describes. Success is a player who can state the plan in a position and see why a move fails before playing it.

## Positioning

Explanations are computed, not generated. Stockfish (via chess-api.com) judges move quality, python-chess computes the board facts, and fixed templates turn those facts into sentences, so explanations cannot hallucinate. An LLM is used only in the on-demand coach chat, and there it may only use the computed facts and must cite them.

## Operating Context

- Analysis page: play a game, or review an imported PGN move by move, with the coach panel (Review, Position (Silman imbalances), Engine, Chat).
- Puzzles page: the Lichess puzzle database, filtered by theme and difficulty; a wrong move gets the same computed review.
- Keyboard shortcuts carried over from v2 (1/2/3 tabs, H hint, D details, G glossary, arrows to browse, I/E import and export PGN, F flip, N new game).
- Architecture: React + TypeScript front-end over a FastAPI server. The Python engine core (from v2) is part of v3, so v3 is self-contained.

## Capabilities and Constraints

- Engine analysis is free (chess-api.com) and cached per position. The chat costs one LLM call per message and is off without `OPENAI_API_KEY`. Puzzles come from the free Lichess API (no key; one request at a time, and a rate limit asks the player to wait a minute).
- Today it runs locally, with one game per server process, and keys stay on the server in `.env`.
- **Open decision:** hosting for several users later. That would need per-user sessions instead of the single shared `Session`, plus auth and secret handling. Not designed yet.

## Evidence on Hand

- No testimonials, user counts or benchmarks exist. Do not invent any.
- Screenshots of v3 in `docs/screenshots/` and the v3 README.

## Product Principles

1. **Computed, not generated (binding).** Every explanation comes from engine output and board facts. The UI must never present LLM text as authoritative. Chat answers are visibly the coach's opinion, grounded in cited facts, and say so when the facts don't cover a question.
