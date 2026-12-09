import type { Review } from "../../api/types";
import { TONE_PILL, TONE_TEXT, labelTone, pointTone, sanWithSymbol } from "../../lib/labels";
import { MoreToggle } from "./Section";

interface Props {
  review: Review;
  details: boolean;
  onMore: () => void;
}

/** One move, key lines only; details show everything (v2's review card). */
export default function ReviewCard({ review, details, onMore }: Props) {
  const tone = labelTone(review.label);
  const points = review.points.filter((p) => !p.endsWith(":"));
  const hasKey = !!(review.problem || review.better);
  const shown = details ? points : points.slice(0, hasKey ? 1 : 2);

  return (
    <article>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-lg font-bold tabular-nums">
          {review.number}
          {sanWithSymbol(review.san, review.label)}
        </h3>
        {review.label && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${TONE_PILL[tone]}`}>
            {review.label}
          </span>
        )}
      </div>
      <p className="text-sm text-slate-600">
        {review.side} · {review.evalText}
      </p>
      {review.problem && <p className="mt-2 text-sm text-bad">{review.problem}</p>}
      {review.better && <p className="mt-1 text-sm text-good">{review.better}</p>}
      {shown.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 marker:text-slate-400">
          {shown.map((p) => {
            const { text, tone } = pointTone(p);
            return (
              <li key={p} className={tone ? TONE_TEXT[tone] : undefined}>
                {tone && (
                  <span className="sr-only">{tone === "good" ? "Good change: " : "Bad change: "}</span>
                )}
                {text}
              </li>
            );
          })}
        </ul>
      )}
      <MoreToggle hidden={points.length - shown.length} onClick={onMore} />
    </article>
  );
}
