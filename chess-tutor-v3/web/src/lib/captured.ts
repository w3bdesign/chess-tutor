const PIECES = ["q", "r", "b", "n", "p"] as const; // most valuable first
type Piece = (typeof PIECES)[number];

const START: Record<Piece, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const VALUE: Record<Piece, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };

export interface Captured {
  /** Black pieces White has taken (lowercase letters), most valuable first. */
  byWhite: string[];
  /** White pieces Black has taken (lowercase letters), most valuable first. */
  byBlack: string[];
  /** Material balance in pawns from White's side (+ = White ahead). */
  balance: number;
}

/** Captured material from the FEN's piece placement (promotions counted as v1 did). */
export function capturedFromFen(fen: string): Captured {
  const placement = fen.split(" ", 1)[0]!; // split always yields one element
  const count = (ch: string) => placement.split(ch).length - 1;
  const byWhite: string[] = [];
  const byBlack: string[] = [];
  let balance = 0;
  for (const p of PIECES) {
    const white = count(p.toUpperCase());
    const black = count(p);
    byWhite.push(...Array<string>(Math.max(0, START[p] - black)).fill(p));
    byBlack.push(...Array<string>(Math.max(0, START[p] - white)).fill(p));
    balance += (white - black) * VALUE[p];
  }
  return { byWhite, byBlack, balance };
}
