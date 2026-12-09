import type { MoveEntry } from "../api/types";
import { TONE_TEXT, labelTone, sanWithSymbol } from "../lib/labels";
import { formatMove } from "../lib/pieces";

interface Props {
  moves: MoveEntry[];
  /** Number of plies shown on the board (highlights that move). */
  viewPly: number;
  onSelect?: (ply: number) => void;
}

/** v1's move table (Unicode glyphs), with v2's quality marks; click a move to view it. */
export default function MoveHistory({ moves, viewPly, onSelect }: Props) {
  const pairs: { n: number; white?: MoveEntry; black?: MoveEntry }[] = [];
  for (const m of moves) {
    const n = Math.floor(m.ply / 2);
    pairs[n] ??= { n: n + 1 };
    pairs[n][m.color] = m;
  }

  if (moves.length === 0) {
    return <p className="px-1 py-2 text-sm text-slate-500">No moves yet.</p>;
  }

  const cell = (m?: MoveEntry) => {
    if (!m) return <td />;
    const current = m.ply === viewPly - 1;
    const sym = sanWithSymbol(m.san, m.label).slice(m.san.length);
    return (
      <td className="py-0.5">
        <button
          type="button"
          onClick={() => onSelect?.(m.ply + 1)}
          aria-current={current ? "step" : undefined}
          className={`w-full rounded px-2 py-0.5 text-left tabular-nums hover:bg-slate-100 ${
            current ? "bg-blue-50 font-semibold ring-1 ring-blue-200" : ""
          }`}
        >
          {formatMove(m.piece, m.san, m.color)}
          {sym && <span className={`ml-0.5 font-semibold ${TONE_TEXT[labelTone(m.label)]}`}>{sym}</span>}
        </button>
      </td>
    );
  };

  return (
    <table className="w-full text-sm">
      <thead className="sr-only">
        <tr>
          <th>Move</th>
          <th>White</th>
          <th>Black</th>
        </tr>
      </thead>
      <tbody>
        {pairs.map((p) => (
          <tr key={p.n} className="even:bg-slate-50">
            <td className="w-10 py-0.5 pr-1 text-right text-slate-500 tabular-nums">{p.n}.</td>
            {cell(p.white)}
            {cell(p.black)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
