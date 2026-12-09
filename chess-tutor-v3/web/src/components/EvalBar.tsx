import type { ColorName } from "../api/types";
import { shortScore, whiteShare } from "../lib/evaluation";

interface Props {
  cp: number | null;
  mate: number | null;
  orientation: ColorName;
}

/** v2's broadcast-style bar: White's share fills from White's side of the board. */
export default function EvalBar({ cp, mate, orientation }: Props) {
  const share = whiteShare(cp, mate);
  const score = shortScore(cp, mate);
  const whiteAtBottom = orientation === "white";
  const whiteAhead = share >= 0.5;

  return (
    <div
      className="relative w-6 shrink-0 overflow-hidden rounded border border-slate-300 bg-slate-800 sm:w-7"
      role="meter"
      aria-label="Evaluation, White's perspective"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={score || "unknown"}
    >
      <div
        className={`absolute inset-x-0 bg-white transition-[height] duration-500 ease-out ${
          whiteAtBottom ? "bottom-0" : "top-0"
        }`}
        style={{ height: `${share * 100}%` }}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-blue-500/60" />
      {score && (
        <span
          className={`absolute inset-x-0 text-center text-[11px] font-semibold tabular-nums ${
            whiteAhead === whiteAtBottom ? "bottom-1" : "top-1"
          } ${whiteAhead ? "text-slate-800" : "text-white"}`}
        >
          {score}
        </span>
      )}
    </div>
  );
}
