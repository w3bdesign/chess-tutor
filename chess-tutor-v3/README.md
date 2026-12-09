# Chess Tutor v3

v2's explaining engine core with v1's design. v3 is a **React + TypeScript** web UI over a small **FastAPI** server. It is self-contained: the engine core (originally v2's `chess_tutor` package) lives in `server/chess_tutor/`, so v3 needs nothing from the v1 or v2 folders.

Every move, yours and your opponent's, is reviewed in plain English: a quality label, what the move does, the Silman imbalances it changes, and for weak moves the punishing line and what was better. Arrows and highlighted squares on the board show what the text describes. Explanations are **computed, not generated** (Stockfish via chess-api.com, python-chess facts, fixed templates). An LLM (default `google/gemini-4-neon` via the Vercel AI Gateway) is optional: it answers the coach chat, which must cite those facts, and proposes the local opponent's moves, with Stockfish vetoing any blunder.

## Screenshots

The screenshots show Légal's mate (Paris, 1750), imported as PGN and reviewed by the real engine.

**Review.** 5...Bxd1? wins the queen but allows mate in two. The red arrow is White's punishing reply (6.Bxf7+); the green arrow is what was better (5...dxe5).

![Review tab: 5...Bxd1? marked as a Mistake, with the punishing line and the better move](docs/screenshots/review.png)

**Position** (Details on). Silman imbalances and plan ideas for both sides; blue squares mark what each fact is about.

![Position tab: development imbalance with the undeveloped pieces outlined in blue](docs/screenshots/position.png)

**Engine.** Candidate lines with their loss against the best move, and v1's move table with v2's quality marks. Click a move to jump to it.

![Engine tab: three candidate lines and the annotated move list](docs/screenshots/engine.png)

**Phone (390 px).** The coach panel moves below the board.

<img src="docs/screenshots/mobile.png" alt="The same review on a phone-sized screen" width="300">

## What's where

| Part | From | Notes |
| --- | --- | --- |
| Engine, reviews, Silman imbalances, PGN, chat, Lichess Maia | **v2** (`chess_tutor.*`) | Copied into `server/chess_tutor/` with v2's tests (`tests/core/`); the pygame GUI was left out. |
| Game flow | **v2** `GameController` (now `chess_tutor.game`) | No pygame. Driven by the server's 10 Hz tick instead of the Pygame render loop. |
| Look and feel | **v1** | Slate page, white cards, slate navbar, classic brown board, move table with piece glyphs, captured pieces. |
| Puzzles | **v1** flow, new source | Lichess puzzle database (no key) with a theme and difficulty picker that the browser remembers. The opponent's last move is highlighted, and a wrong move gets a v2 review. |
| New in v3 | | Promotion picker (v2 always queened), clickable move list, mobile layout, accessible tabs and controls. |

```
chess-tutor-v3/
├── server/chess_tutor/       # engine core (from v2)
│   ├── engine/               # chess-api.com provider, candidate lines, LLM move proposals
│   ├── explain/              # move reviews, Silman imbalances, PGN, grounded chat, glossary
│   ├── lichess/              # Lichess Maia opponent
│   ├── game/                 # GameController (game flow) and view helpers
│   └── config.py             # settings from .env
├── server/chess_tutor_api/
│   ├── app.py        # FastAPI: REST actions, WebSocket /api/ws, serves web/dist
│   ├── session.py    # owns the GameController and ticks it (tutor moves, coaching, Lichess)
│   ├── schemas.py    # core objects → JSON view-model (TypedDicts, mirrored in web/src/api/types.ts)
│   └── puzzles.py    # Lichess puzzle API client (/api/puzzle/next)
├── tests/            # pytest: API tests with a fake offline analysis provider
│   └── core/         # the engine core's own tests (from v2)
├── scripts/          # live checks against the real engine and LLM (need network and keys)
├── web/              # Vite + React 19 + TypeScript + Tailwind v4 + Zustand + TanStack Query + Vitest
├── PRODUCT.md        # product context (Impeccable)
└── DESIGN.md         # visual system (Impeccable), plus .impeccable/design.json
```

## Setup

Requirements: Python 3.11+ (3.14 works because v3 doesn't need pygame), [uv](https://docs.astral.sh/uv/), and Node.js 20+.

```bash
cd chess-tutor-v3
cp .env.example .env          # optional keys: Lichess bots, LLM chat
uv sync --extra dev           # installs the server, its engine core and FastAPI
cd web && npm install && cd ..
```

Every setting is listed with a comment in [`.env.example`](.env.example); Puzzles need no key; if Lichess rate-limits them, setting `LICHESS_TOKEN` raises the limit (it also switches the opponent to the Lichess Maia bot). Without any keys you play the local engine; the chat explains what it needs.

## Run

**One command** (builds the UI once, then serves UI and API on one port):

```bash
cd web && npm run build && cd ..
uv run chess-tutor-v3         # http://127.0.0.1:8000  (HOST / PORT env vars to change)
```

**Development** (hot reload in two terminals):

```bash
uv run uvicorn chess_tutor_api.app:create_app --factory --reload   # API on :8000
cd web && npm run dev                                              # UI on :5173, proxies /api
```

## Using it

Click or drag to move. Right-click a highlighted target square for "what if I played that?". The coach panel has **Review**, **Position** (Silman imbalances and plans), **Engine** (lines and move list) and **Chat** tabs.

| Key | Action |
| --- | --- |
| `1` `2` `3` / `C` | Review / Position / Engine / Chat (`Tab` cycles) |
| `H` | Show or hide the engine's suggested move |
| `D` | Details: every point, attack arrows, fact squares |
| `G` | Glossary of the terms used |
| `←` `→` `Home` `End` | Step through the game (or click a move) |
| `I` / `E` | Import PGN (file or paste) / export annotated PGN |
| `F` / `N` | Flip board / new game |

## API

| Endpoint | Calls (`GameController`) |
| --- | --- |
| `GET /api/state`, `WS /api/ws` | Full view-model; the socket pushes it whenever it changes |
| `POST /api/move {from,to,promotion?}` | `try_player_move` |
| `GET /api/legal/{square}` | `legal_targets` |
| `POST /api/whatif {from,to}` | `explain_why_not` |
| `POST /api/view {ply}` or `{delta}` | `set_view` / `step_view` |
| `POST /api/play-from-here` | `play_from_here` |
| `POST /api/new {color}` | Closes the controller (resigns a Lichess game) and starts a new one |
| `POST /api/pgn/import` (text/plain) / `GET /api/pgn/export` | `load_pgn` → analysis mode / `export_pgn_text` |
| `POST /api/chat {question}` | `ask_chat` |
| `POST /api/review {fen,uci}` | Stateless `review_move` (Puzzles page) |
| `GET /api/puzzle?angle=&difficulty=` | Next Lichess puzzle; `angle` is a theme key (`mix`, `fork`, `mateIn2`, ...), `difficulty` is `easiest` … `hardest`. 422 on unknown values, 429 when Lichess rate-limits |
| `GET /api/glossary` | Core glossary |

## Checks

```bash
uv run pytest            # API tests (offline)
uv run ruff check .      # lint
uv run ty check          # Python type check (Astral ty)
cd web
npm run check            # tsc + eslint + vitest
npm run build
```

### Test coverage

```bash
uv run pytest --cov          # Python; fails below 100%
cd web && npm run coverage   # frontend; HTML report in web/coverage/, fails below 100%
```

| Suite | Tests | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- | --- |
| Server API (`chess_tutor_api`) | 48 | 100% | 100% | – | 100% |
| Engine core (`chess_tutor`, from v2) | 335 | 100% | 100% | – | 100% |
| Web (`web/src`) | 123 | 100% | 100% | 100% | 100% |

Every floor is 100%, so a change that adds untested code fails the coverage command. The only exclusion is the server's `main()` (`# pragma: no cover`), which just starts uvicorn; the frontend has no ignore comments. Code that tests showed to be unreachable was deleted rather than tested. Live checks against the real services are opt-in: `uv run pytest -m live`, and `uv run python scripts/review_live.py` or `scripts/chat_live.py` (needs network; the chat needs `OPENAI_API_KEY`).

Engine-core tests use small real positions with hand-written engine lines: every Silman imbalance and the plan it suggests, every branch of the move review (forks, pins, hanging pieces, missed mates, garbled engine lines), PGN and the grounded chat, the chess-api.com socket (faked), the Lichess client against a local HTTP server, and the Lichess session and game controller with scripted streams and staged races.

Server tests run the real engine core with a fake offline analysis provider. They cover the REST API and its validation, WebSocket pushes, the background loop (dead sockets, a failing tick), PGN round trips, chat with a fake LLM, mate and draw wording, settings wiring, the Lichess puzzle client and its filters, errors and rate limit (mocked HTTP) and production static serving.

Web tests use Vitest + Testing Library in jsdom: pure helpers, the API client, every panel tab, the board (click-to-move, promotion picker, right-click "what if"), keyboard shortcuts, PGN import (pasted and file) and export, saved preferences, the WebSocket feed with reconnect backoff, and the puzzle flow from both sides, plus the theme and difficulty picker. jsdom can't drag pieces, so `Board.drag.test.tsx` stubs react-chessboard and calls its drag handlers directly; the agent-browser check below covers moves in a real browser.

**Design checks** use [Impeccable](https://impeccable.style/), installed at the repo root (`.claude/skills/impeccable`). Its hooks run in Claude Code sessions opened in the repo. To scan the running app by hand:

```bash
../.claude/skills/impeccable/scripts/impeccable detect http://localhost:8000/
```

**End-to-end** checks use [agent-browser](https://github.com/vercel-labs/agent-browser) (`npm i -g agent-browser && agent-browser install --with-deps`). On Ubuntu 23.10+, pass `--args "--no-sandbox"` when opening a session, because AppArmor blocks Chrome's sandbox.

## Open decisions

- **Hosting for several users** (see PRODUCT.md): the server holds one game (`Session`) per process, which suits local use. Hosting would need per-user sessions and auth.
