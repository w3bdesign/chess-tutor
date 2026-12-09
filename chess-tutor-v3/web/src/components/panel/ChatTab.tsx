import { type FormEvent, useState } from "react";

import { api } from "../../api/client";
import type { GameState } from "../../api/types";
import { cleanAi } from "../../lib/text";
import { useGameStore } from "../../stores/useGameStore";

const EXAMPLES = [
  "What is the plan here?",
  "Why is my last move a mistake?",
  "Which piece should I improve?",
];

/** Grounded coach chat (v2's C): cites computed facts; cited squares light up. */
export default function ChatTab({ game, inputId }: { game: GameState; inputId: string }) {
  const run = useGameStore((s) => s.run);
  const [question, setQuestion] = useState("");

  if (!game.chatEnabled) {
    return (
      <p className="text-sm text-slate-600">
        The chat needs an LLM. Set <code className="kbd">OPENAI_API_KEY</code> (plus{" "}
        <code className="kbd">OPENAI_BASE_URL</code> and <code className="kbd">OPENAI_MODEL</code>)
        in <code className="kbd">.env</code> and restart the server.
      </p>
    );
  }

  const send = async (e?: FormEvent, text = question) => {
    e?.preventDefault();
    if (game.chatBusy) return; // an example chip can still be clicked while busy
    if (await run(() => api.chat(text.trim()))) setQuestion("");
  };

  const pairs: { q: string; a: string | null }[] = [];
  for (const m of game.chat) {
    if (m.role === "user") pairs.push({ q: m.text, a: null });
    else if (pairs.length) pairs[pairs.length - 1]!.a = m.text;
  }

  return (
    <div>
      <form onSubmit={send} className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          Ask about this position
        </label>
        <input
          id={inputId}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") (e.target as HTMLInputElement).blur();
          }}
          placeholder="Ask about this position…"
          maxLength={2000}
          className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
        />
        <button type="submit" className="btn btn-primary" disabled={!question.trim() || game.chatBusy}>
          Ask
        </button>
      </form>

      {pairs.length === 0 ? (
        <div className="mt-4 text-sm text-slate-600">
          <p>
            The coach only uses the engine lines and the computed facts, and says so when they
            don’t cover your question. The squares it refers to light up.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  onClick={() => void send(undefined, ex)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100"
                >
                  {ex}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ol className="mt-4 space-y-4" aria-live="polite">
          {[...pairs].reverse().slice(0, 5).map((p, i) => (
            <li key={`${pairs.length - i}-${p.q}`} className="border-t border-slate-200 pt-3 first:border-0 first:pt-0">
              <p className="text-sm font-semibold text-slate-500">{p.q}</p>
              {p.a === null ? (
                <p className="mt-1 text-sm text-warn" role="status">
                  Thinking…
                </p>
              ) : (
                <>
                  {cleanAi(p.a)
                    .split("\n")
                    .filter((l) => l.trim())
                    .map((l, j) => (
                      <p key={j} className="mt-1 text-sm text-slate-700">
                        {l}
                      </p>
                    ))}
                  <p className="mt-1.5 text-xs text-slate-500">
                    AI coach · based on the engine lines and computed facts
                  </p>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
