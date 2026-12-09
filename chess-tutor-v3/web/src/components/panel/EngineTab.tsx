import type { GameState } from "../../api/types";
import { useGameStore } from "../../stores/useGameStore";
import MoveHistory from "../MoveHistory";
import Section from "./Section";

interface Props {
  game: GameState;
  onSelectPly: (ply: number) => void;
}

/** Why there are no engine lines: a finished game has nothing to analyse. */
function noLinesText(game: GameState): string {
  const finished = game.eval.cp === null && game.eval.mate === null && game.eval.words;
  return finished ? `No moves to analyse: ${game.eval.words.toLowerCase()}.` : "No analysis yet.";
}

/** Candidate lines + the move list (v2's Engine tab, v1's move table). */
export default function EngineTab({ game, onSelectPly }: Props) {
  const details = useGameStore((s) => s.details);
  const rows = game.rows.slice(0, details ? 6 : 3);
  return (
    <div>
      <Section title="Engine lines">
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">{noLinesText(game)}</p>
        ) : (
          <ol className="space-y-2">
            {rows.map((r) => (
              <li key={r.uci} className="text-sm">
                <div className="flex items-baseline gap-2">
                  <span className={`font-semibold ${r.isBest ? "text-good" : ""}`}>{r.move}</span>
                  <span className="font-mono tabular-nums">{r.score}</span>
                  {r.lossCp > 0 && (
                    <span className="font-mono text-slate-500 tabular-nums">
                      (−{(r.lossCp / 100).toFixed(2)})
                    </span>
                  )}
                </div>
                {(r.pvSan || r.pv) && (
                  <p className="font-mono text-xs break-words text-slate-500">{r.pvSan || r.pv}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>
      <Section title="Moves">
        <MoveHistory moves={game.moves} viewPly={game.viewPly} onSelect={onSelectPly} />
      </Section>
    </div>
  );
}
