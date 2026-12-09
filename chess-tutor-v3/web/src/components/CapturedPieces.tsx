import { capturedFromFen } from "../lib/captured";
import { pieceGlyph } from "../lib/pieces";

/** v1's captured-pieces strip, computed from the position shown. */
export default function CapturedPieces({ fen }: { fen: string }) {
  const { byWhite, byBlack, balance } = capturedFromFen(fen);
  if (byWhite.length === 0 && byBlack.length === 0) return null;

  const row = (label: string, pieces: string[], color: "white" | "black", lead: number) => (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-sm font-semibold">{label}</span>
      <span className="truncate text-xl leading-none" aria-label={`${pieces.length} pieces`}>
        {pieces.map((p) => pieceGlyph(p, color)).join("") || "–"}
      </span>
      {lead > 0 && <span className="text-sm text-slate-500 tabular-nums">+{lead}</span>}
    </div>
  );

  return (
    <div className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 rounded bg-slate-200/60 px-3 py-2">
      {row("White took", byWhite, "black", balance)}
      {row("Black took", byBlack, "white", -balance)}
    </div>
  );
}
