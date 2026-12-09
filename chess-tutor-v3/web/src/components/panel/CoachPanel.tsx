import { type KeyboardEvent, useRef } from "react";

import type { GameState } from "../../api/types";
import { CHAT_INPUT_ID, TABS } from "../../lib/tabs";
import { useGameStore } from "../../stores/useGameStore";
import ChatTab from "./ChatTab";
import EngineTab from "./EngineTab";
import PositionTab from "./PositionTab";
import ReviewTab from "./ReviewTab";


interface Props {
  game: GameState;
  onSelectPly: (ply: number) => void;
}

export default function CoachPanel({ game, onSelectPly }: Props) {
  const { tab, setPref, details, glossary, togglePref } = useGameStore();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onTabKey = (e: KeyboardEvent, index: number) => {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (index + delta + TABS.length) % TABS.length;
    setPref("tab", TABS[next]!.id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="card flex min-h-[28rem] flex-col">
      <div className="flex flex-wrap-reverse items-end justify-between gap-x-2 border-b border-slate-200 px-2 pt-2">
        <div role="tablist" aria-label="Coach" className="flex">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setPref("tab", t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${
                tab === t.id
                  ? "border-blue-500 text-ink"
                  : "border-transparent text-slate-500 hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-1 pb-1">
          <button
            type="button"
            aria-pressed={details}
            onClick={() => togglePref("details")}
            title="Details (D)"
            className={`rounded px-2 py-1 text-xs font-medium ${details ? "bg-slate-200 text-ink" : "text-slate-500 hover:bg-slate-100"}`}
          >
            Details
          </button>
          <button
            type="button"
            aria-pressed={glossary}
            onClick={() => togglePref("glossary")}
            title="Glossary (G)"
            className={`rounded px-2 py-1 text-xs font-medium ${glossary ? "bg-slate-200 text-ink" : "text-slate-500 hover:bg-slate-100"}`}
          >
            Glossary
          </button>
        </div>
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="flex-1 overflow-y-auto p-4 lg:max-h-[calc(100vh-14rem)]"
      >
        <h2 className="sr-only">{TABS.find((t) => t.id === tab)?.label}</h2>
        {tab === "review" && <ReviewTab game={game} />}
        {tab === "position" && <PositionTab game={game} />}
        {tab === "engine" && <EngineTab game={game} onSelectPly={onSelectPly} />}
        {tab === "chat" && <ChatTab game={game} inputId={CHAT_INPUT_ID} />}
      </div>
    </div>
  );
}
