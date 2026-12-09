/**
 * Share of the eval bar that belongs to White (0..1), using the Lichess
 * win-chance curve that v2's move labels are built on. Mate fills the bar.
 */
export function whiteShare(cp: number | null, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 1 : mate < 0 ? 0 : 0.5;
  if (cp === null) return 0.5;
  const win = 2 / (1 + Math.exp(-0.00368208 * cp)) - 1; // -1..1
  return (win + 1) / 2;
}

/** Short score for the bar label: "+0.4", "-2.1", "M3". */
export function shortScore(cp: number | null, mate: number | null): string {
  if (mate !== null) return `M${Math.abs(mate)}`;
  if (cp === null) return "";
  const pawns = cp / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}
