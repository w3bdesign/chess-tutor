import { Chess } from "chess.js";

import type { MoveEntry } from "../api/types";

/** Replay ``moves`` (UCI) from ``fen``: the position and v1-style move entries. */
export function replay(fen: string, moves: string[]): { fen: string; entries: MoveEntry[] } {
  const chess = new Chess(fen);
  const offset = chess.turn() === "b" ? 1 : 0; // keep White/Black columns aligned
  const entries = moves.map((uci, i) => {
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    return {
      ply: i + offset,
      san: m.san,
      uci: m.lan,
      piece: m.piece,
      color: m.color === "w" ? "white" : "black",
      label: "",
    } satisfies MoveEntry;
  });
  return { fen: chess.fen(), entries };
}

/**
 * The solution move ``uci`` stands for, or ``null`` if it isn't the expected one.
 * Without a promotion piece, from/to is enough (the board would auto-queen).
 */
export function matchSolution(uci: string, expected: string | undefined): string | null {
  if (expected === undefined) return null;
  const exact = uci === expected;
  const sameSquares = uci.length === 4 && uci === expected.slice(0, 4);
  return exact || sameSquares ? expected : null;
}
