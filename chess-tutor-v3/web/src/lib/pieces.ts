import type { ColorName } from "../api/types";

const GLYPHS: Record<ColorName, Record<string, string>> = {
  white: { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" },
  black: { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" },
};

/** Unicode glyph for a piece letter (case-insensitive), as in v1's move list. */
export function pieceGlyph(piece: string, color: ColorName): string {
  return GLYPHS[color][piece.toLowerCase()] ?? "";
}

/** v1's move-list format: the moving piece's glyph followed by the SAN. */
export function formatMove(piece: string, san: string, color: ColorName): string {
  return `${pieceGlyph(piece, color)}${san}`;
}
