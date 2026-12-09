import type { GameState } from "../../api/types";
import { TONE_TEXT, labelTone, sanWithSymbol } from "../../lib/labels";
import { ERROR_STATUSES } from "../../lib/text";
import { useGameStore } from "../../stores/useGameStore";
import Glossary from "./Glossary";
import ReviewCard from "./ReviewCard";
import Section from "./Section";

export default function ReviewTab({ game }: { game: GameState }) {
  const { details, hint, glossary, togglePref } = useGameStore();
  const terms: string[] = [];

  const notice =
    game.atLatest &&
    (game.headline.startsWith("What if") ||
      game.status.startsWith("Game over") ||
      ERROR_STATUSES.includes(game.status) ||
      game.status.includes("rejected")) &&
    !!(game.headline || game.narrative);
  const narrative = game.narrative.split("\n").filter((l) => l.trim());

  if (game.review) terms.push(...game.review.terms);
  const coaching = game.isHumanTurn ? game.coaching : null;
  if (coaching) terms.push(...coaching.terms);

  return (
    <div>
      {notice && (
        <div className="mb-4 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          {game.headline && <p className="font-semibold text-blue-900">{game.headline}</p>}
          {(details ? narrative : narrative.slice(0, 4)).map((l) => (
            <p key={l} className="mt-1 text-slate-700">
              {l}
            </p>
          ))}
        </div>
      )}

      {game.summary && (
        <Section
          title={`Game summary${
            game.summary.reviewed < game.summary.total
              ? ` (${game.summary.reviewed}/${game.summary.total} reviewed)`
              : ""
          }`}
        >
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="font-medium" />
                <th className="font-medium text-warn">?!</th>
                <th className="font-medium text-mistake">?</th>
                <th className="font-medium text-bad">??</th>
              </tr>
            </thead>
            <tbody>
              {[game.summary.white, game.summary.black].map((s) => (
                <tr key={s.side}>
                  <td className="py-0.5 pr-2 font-medium">{s.side}</td>
                  <td>{s.inaccuracies}</td>
                  <td>{s.mistakes}</td>
                  <td>{s.blunders}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {details &&
            game.summary.turningPoints.map((r) => (
              <p key={r.ply} className={`mt-1 text-sm ${TONE_TEXT[labelTone(r.label)]}`}>
                Turning point: {r.number}
                {sanWithSymbol(r.san, r.label)} {r.label} ({r.side})
              </p>
            ))}
        </Section>
      )}

      <div className={game.summary ? "mt-5" : ""}>
        {game.viewPly > 0 && !game.review && (
          <p className="text-sm text-warn" role="status">
            Analysing the last move…
          </p>
        )}
        {game.review && (
          <ReviewCard review={game.review} details={details} onMore={() => togglePref("details")} />
        )}
        {game.previousReview && (
          <p className="mt-2 text-sm text-slate-500">
            Before: {game.previousReview.number}
            {sanWithSymbol(game.previousReview.san, game.previousReview.label)}{" "}
            {game.previousReview.label} (
            {game.previousReview.side})
          </p>
        )}
      </div>

      {coaching && (
        <Section title="Your turn">
          <ul className="space-y-1.5 text-sm">
            {coaching.warnings.slice(0, 2).map((w) => (
              <li key={w} className="text-warn">
                {w}
              </li>
            ))}
            {(details ? coaching.plans : coaching.plans.slice(0, 1)).map((p) => (
              <li key={p} className="text-slate-700">
                <span className="font-semibold">Plan:</span> {p}
              </li>
            ))}
          </ul>
          {hint ? (
            <p className="mt-2 text-sm text-good">{coaching.bestText}</p>
          ) : (
            <button
              type="button"
              onClick={() => togglePref("hint")}
              className="mt-2 text-sm font-medium text-blue-600 hover:underline"
            >
              Show the engine’s move <span className="kbd ml-1">H</span>
            </button>
          )}
        </Section>
      )}

      {game.viewPly === 0 && !game.analysisMode && game.atLatest && (
        <p className="text-sm text-slate-500">
          Make a move. Every move, yours and your opponent’s, gets reviewed here.
        </p>
      )}

      {glossary && <Glossary terms={terms} />}
    </div>
  );
}
