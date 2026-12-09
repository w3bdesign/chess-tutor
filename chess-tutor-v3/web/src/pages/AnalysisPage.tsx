import { useMemo, useState } from "react";

import { api } from "../api/client";
import type { ColorName } from "../api/types";
import Board from "../components/Board";
import CapturedPieces from "../components/CapturedPieces";
import EvalBar from "../components/EvalBar";
import { FirstIcon, LastIcon, NextIcon, PrevIcon } from "../components/icons";
import ImportDialog from "../components/ImportDialog";
import StatusCard from "../components/StatusCard";
import CoachPanel from "../components/panel/CoachPanel";
import { useShortcuts } from "../hooks/useShortcuts";
import { overlaysFor } from "../lib/overlays";
import { CHAT_INPUT_ID, TABS } from "../lib/tabs";
import { useGameStore } from "../stores/useGameStore";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

export default function AnalysisPage() {
  const store = useGameStore();
  const { game, connection, run, tab, details, hint, flipped, setPref, togglePref } = store;
  const [importOpen, setImportOpen] = useState(false);

  const orientation: ColorName = useMemo(() => {
    const base = game?.analysisMode ? "white" : (game?.humanColor ?? "white");
    return flipped ? (base === "white" ? "black" : "white") : base;
  }, [game?.analysisMode, game?.humanColor, flipped]);

  const overlays = useMemo(
    () => (game ? overlaysFor(game, { tab, details, hint }) : { arrows: [], marks: [] }),
    [game, tab, details, hint],
  );

  const view = (target: { ply: number } | { delta: number }) => void run(() => api.view(target));
  const newGame = () => {
    if (game && game.totalPly > 0 && !game.gameOver && !game.analysisMode) {
      if (!window.confirm("Start a new game? The current game will be resigned.")) return;
    }
    void run(() => api.newGame(game?.humanColor ?? "white"));
  };
  const exportPgn = async () => {
    try {
      download(`chess-tutor-${new Date().toISOString().slice(0, 10)}.pgn`, await api.exportPgn());
    } catch (err) {
      useGameStore.setState({ error: (err as Error).message });
    }
  };

  useShortcuts({
    "1": () => setPref("tab", "review"),
    "2": () => setPref("tab", "position"),
    "3": () => setPref("tab", "engine"),
    c: () => {
      setPref("tab", "chat");
      setTimeout(() => document.getElementById(CHAT_INPUT_ID)?.focus(), 0);
    },
    Tab: (e) => {
      const i = TABS.findIndex((t) => t.id === tab);
      setPref("tab", TABS[(i + (e.shiftKey ? -1 : 1) + TABS.length) % TABS.length]!.id);
    },
    h: () => togglePref("hint"),
    g: () => togglePref("glossary"),
    d: () => togglePref("details"),
    f: () => togglePref("flipped"),
    n: newGame,
    i: () => setImportOpen(true),
    e: () => void exportPgn(),
    ArrowLeft: () => view({ delta: -1 }),
    ArrowRight: () => view({ delta: 1 }),
    Home: () => view({ ply: 0 }),
    End: () => game && view({ ply: game.totalPly }),
  });

  const interactive = !!game && game.isHumanTurn && connection === "open";
  const title = game?.analysisMode
    ? `${game.headers.White || "White"} – ${game.headers.Black || "Black"}`
    : `You (${game?.humanColor ?? "white"}) vs ${game?.opponent ?? "Tutor"}`;

  return (
    <>
      <header className="card mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
        <h1 className="text-2xl font-bold">Chess Tutor</h1>
        <p className="text-sm text-slate-600">
          {title}
          {game?.clocks && (
            <span className="ml-3 font-mono tabular-nums">
              {game.clocks.you} · {game.clocks.opponent}
            </span>
          )}
        </p>
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 lg:w-[60%] xl:w-2/3">
          <StatusCard game={game} connection={connection} />

          <div className="card mt-4 p-3 sm:p-4">
            <div className="mx-auto flex max-w-[min(100%,calc(100vh-15rem))] gap-2 sm:gap-3">
              <EvalBar cp={game?.eval.cp ?? null} mate={game?.eval.mate ?? null} orientation={orientation} />
              <div className="min-w-0 flex-1">
                <Board
                  fen={game?.fen ?? "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"}
                  orientation={orientation}
                  interactive={interactive}
                  arrows={overlays.arrows}
                  marks={overlays.marks}
                  lastMove={game?.lastMove}
                  checkSquare={game?.checkSquare}
                  onMove={(from, to, promotion) => run(() => api.move(from, to, promotion))}
                  onWhatIf={(from, to) => {
                    setPref("tab", "review");
                    void run(() => api.whatIf(from, to));
                  }}
                />
              </div>
            </div>
            {game && <CapturedPieces fen={game.fen} />}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={newGame}>
              New game
            </button>
            <div className="flex gap-1" role="group" aria-label="Browse moves">
              <button type="button" className="btn btn-icon" aria-label="First move (Home)" title="First move (Home)" onClick={() => view({ ply: 0 })} disabled={!game || game.viewPly === 0}><FirstIcon /></button>
              <button type="button" className="btn btn-icon" aria-label="Previous move (←)" title="Previous move (←)" onClick={() => view({ delta: -1 })} disabled={!game || game.viewPly === 0}><PrevIcon /></button>
              <button type="button" className="btn btn-icon" aria-label="Next move (→)" title="Next move (→)" onClick={() => view({ delta: 1 })} disabled={!game || game.atLatest}><NextIcon /></button>
              <button type="button" className="btn btn-icon" aria-label="Latest move (End)" title="Latest move (End)" onClick={() => game && view({ ply: game.totalPly })} disabled={!game || game.atLatest}><LastIcon /></button>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => togglePref("flipped")} title="Flip board (F)">
              Flip
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)} title="Import PGN (I)">
              Import PGN
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void exportPgn()} disabled={!game?.totalPly} title="Export annotated PGN (E)">
              Export PGN
            </button>
            {game?.canPlayFromHere && (
              <button type="button" className="btn btn-secondary" onClick={() => void run(api.playFromHere)}>
                Play from here
              </button>
            )}
          </div>
          <p className="mt-3 hidden text-xs text-slate-600 sm:block">
            Click or drag to move. Right-click a highlighted square for “what if?”. Keys:{" "}
            <span className="kbd">1</span> <span className="kbd">2</span> <span className="kbd">3</span> tabs,{" "}
            <span className="kbd">H</span> hint, <span className="kbd">D</span> details,{" "}
            <span className="kbd">G</span> glossary, <span className="kbd">←</span>
            <span className="kbd">→</span> browse, <span className="kbd">F</span> flip.
          </p>
        </div>

        <div className="min-w-0 lg:sticky lg:top-4 lg:w-[40%] xl:w-1/3">
          {game ? (
            <CoachPanel game={game} onSelectPly={(ply) => view({ ply })} />
          ) : (
            <div className="card p-4 text-sm text-slate-500">Loading…</div>
          )}
        </div>
      </div>

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={(pgn) => run(() => api.importPgn(pgn))}
      />
    </>
  );
}
