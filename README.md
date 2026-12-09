# Chess Tutor

A chess tutor that explains every move, yours and your opponent's, in plain English. Each move gets a quality label, what it does, the Silman imbalances it changes and, for weak moves, the punishing line and what was better. Arrows and highlighted squares on the board show what the text describes.

Explanations are **computed, not generated**: Stockfish (via chess-api.com), python-chess board facts and fixed templates. An optional LLM answers questions in a coach chat that must cite those facts, and can propose the local opponent's moves, with Stockfish vetoing blunders.

![Review of 5...Bxd1? in Légal's mate: the punishing line in red, the better move in green](chess-tutor-v3/docs/screenshots/review.png)

## Features

- Play the built-in tutor, or a Lichess Maia bot (a human-like opponent) with a Lichess token.
- Move-by-move review with labels (Best to Blunder), forks, pins, hanging pieces, missed mates.
- Position tab: Silman imbalances (space, pawn structure, bishops vs knights, open files, king safety) and plan ideas for both sides.
- Engine tab: candidate lines with their loss against the best move, and an annotated, clickable move list.
- Import a PGN to review a whole game; export it with the reviews as comments.
- "What if?": right-click a legal square to have a move you didn't play reviewed.
- Puzzles (RapidAPI "Chess Puzzles"), with a review of any wrong move.
- Keyboard shortcuts, promotion picker, and a layout that works on phones.

## Quick start

Requirements: Python 3.11+, [uv](https://docs.astral.sh/uv/) and Node.js 20+.

```bash
git clone https://github.com/w3bdesign/chess-tutor.git
cd chess-tutor/chess-tutor-v3
cp .env.example .env          # all keys optional: LLM chat, Lichess, puzzles
uv sync
cd web && npm install && npm run build && cd ..
uv run chess-tutor-v3         # http://127.0.0.1:8000
```

Without any keys you play the local engine and get full reviews; the chat and puzzles say what they need. See [`chess-tutor-v3/README.md`](chess-tutor-v3/README.md) for settings, development mode, the API, tests and design notes.

## Versions in this repo

| Folder | What it is |
| --- | --- |
| [`chess-tutor-v3/`](chess-tutor-v3) | **Current.** React + TypeScript UI, FastAPI server and the explaining engine core. Self-contained. |
| [`chess-tutor-v2/`](chess-tutor-v2) | Earlier Python desktop app (Pygame). v3 grew out of its engine core. |
| [`chess-tutor/`](chess-tutor) | The first version: a React app with a single engine evaluation and puzzles. v3 keeps its look. |

## Built with

React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, TanStack Query, react-chessboard and chess.js on the front end; FastAPI, python-chess and the OpenAI SDK (for any OpenAI-compatible provider) on the server; [chess-api.com](https://chess-api.com/) for Stockfish analysis; Vitest, pytest, ruff and ty for checks.

## License

MIT. See [LICENSE](LICENSE).
