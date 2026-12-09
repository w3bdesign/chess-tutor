import type { GameState } from "../../api/types";
import { useGameStore } from "../../stores/useGameStore";
import Glossary from "./Glossary";
import Section, { MoreToggle } from "./Section";

/** Silman imbalances + plan ideas (v2's Position tab). */
export default function PositionTab({ game }: { game: GameState }) {
  const { details, glossary, togglePref } = useGameStore();
  const me = game.analysisMode ? game.turn : game.humanColor;
  const opp = me === "white" ? "black" : "white";
  const facts = details ? game.facts : game.facts.slice(0, 5);
  const ideas = details ? game.plans[me] : game.plans[me].slice(0, 3);
  const name = (c: "white" | "black") =>
    game.analysisMode
      ? game.headers[c === "white" ? "White" : "Black"] || (c === "white" ? "White" : "Black")
      : c === game.humanColor
        ? "you"
        : game.opponent;

  return (
    <div>
      <Section title="Imbalances">
        {game.facts.length === 0 ? (
          <p className="text-sm text-slate-500">
            No clear imbalances: the position is balanced and symmetrical.
          </p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {facts.map((f) => (
              <li
                key={f.text}
                className={
                  f.goodFor === me ? "text-good" : f.goodFor ? "text-bad" : "text-slate-700"
                }
              >
                <span className="mr-1.5 text-xs uppercase tracking-wide text-slate-400">
                  {f.category}
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        )}
        <MoreToggle hidden={game.facts.length - facts.length} onClick={() => togglePref("details")} />
      </Section>

      {ideas.length > 0 && (
        <Section title={`Plan ideas for ${name(me)}`}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 marker:text-slate-400">
            {ideas.map((p) => (
              <li key={p.text}>{p.text}</li>
            ))}
          </ul>
        </Section>
      )}
      {details && game.plans[opp].length > 0 && (
        <Section title={`Plan ideas for ${name(opp)}`}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 marker:text-slate-400">
            {game.plans[opp].map((p) => (
              <li key={p.text}>{p.text}</li>
            ))}
          </ul>
        </Section>
      )}
      <p className="mt-4 text-xs text-slate-500">
        <span className="text-good">Green</span> is good for {name(me)},{" "}
        <span className="text-bad">red</span> for {name(opp)}. Blue squares show what each fact is
        about.
      </p>
      {glossary && <Glossary terms={game.facts.flatMap((f) => f.terms)} />}
    </div>
  );
}
