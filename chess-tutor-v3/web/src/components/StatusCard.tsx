import type { GameState } from "../api/types";
import { capitalize } from "../lib/text";
import type { Connection } from "../stores/useGameStore";

interface Props {
  game: GameState | null;
  connection: Connection;
}

/** v1's evaluation card: what the position is worth, and what's happening. */
export default function StatusCard({ game, connection }: Props) {
  const evalText = game?.eval.words ? capitalize(game.eval.words) : "Waiting for analysis";
  return (
    <div className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3">
      <p className="text-lg font-semibold" aria-live="polite">
        {evalText}
      </p>
      <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
        {connection !== "open" ? (
          <span className="text-bad">
            {connection === "connecting" ? "Connecting to the tutor…" : "Lost connection, retrying…"}
          </span>
        ) : (
          <>
            {game?.thinking && (
              <span className="size-2 animate-pulse rounded-full bg-warn" aria-hidden />
            )}
            {game?.status}
          </>
        )}
      </p>
    </div>
  );
}
