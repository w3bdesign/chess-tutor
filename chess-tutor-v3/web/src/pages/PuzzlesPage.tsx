import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "../api/client";
import type {
  ArrowJSON,
  ColorName,
  Promotion,
  Puzzle,
  PuzzleDifficulty,
  PuzzleTheme,
  Review,
} from "../api/types";
import Board from "../components/Board";
import MoveHistory from "../components/MoveHistory";
import ReviewCard from "../components/panel/ReviewCard";
import {
  loadFilters,
  PUZZLE_DIFFICULTIES,
  PUZZLE_THEMES,
  type PuzzleFilters,
  saveFilters,
  themeLabel,
} from "../lib/puzzleFilters";
import { matchSolution, replay } from "../lib/replay";

type Result = "correct" | "wrong" | "solved" | null;

/** v1's puzzle flow on Lichess puzzles, with a v2 review explaining a wrong move. */
export default function PuzzlesPage() {
  const [filters, setFilters] = useState<PuzzleFilters>(loadFilters);
  const query = useQuery({
    queryKey: ["puzzle", filters.angle, filters.difficulty],
    queryFn: () => api.puzzle(filters.angle, filters.difficulty),
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0, // going back to an earlier filter fetches a fresh puzzle, not the solved one
  });
  const puzzle = query.data;

  const choose = (change: Partial<PuzzleFilters>) => {
    const next = { ...filters, ...change };
    setFilters(next);
    saveFilters(next);
  };

  return (
    <>
      <header className="card mb-4 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-2xl font-bold">Chess Puzzle</h1>
          {puzzle && (
            <p className="text-sm text-slate-600">
              Rating {puzzle.rating ?? "?"}
              {puzzle.themes.length > 0 && ` · ${puzzle.themes.slice(0, 3).map(themeLabel).join(", ")}`}
              {" · "}
              <a className="text-blue-700 underline hover:text-blue-900" href={puzzle.url} target="_blank" rel="noreferrer">
                Lichess #{puzzle.id}
              </a>
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <span className="font-semibold text-slate-600">Theme</span>
            <select
              className="select"
              value={filters.angle}
              onChange={(e) => choose({ angle: e.target.value as PuzzleTheme })}
            >
              {PUZZLE_THEMES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="font-semibold text-slate-600">Difficulty</span>
            <select
              className="select"
              value={filters.difficulty}
              onChange={(e) => choose({ difficulty: e.target.value as PuzzleDifficulty })}
            >
              {PUZZLE_DIFFICULTIES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {query.isError ? (
        <div className="lg:w-[60%] xl:w-2/3">
          <div className="card p-4 text-sm" role="alert">
            <p className="font-semibold text-bad">Couldn’t load a puzzle.</p>
            <p className="mt-1 text-slate-600">{(query.error as Error).message}</p>
          </div>
          <button type="button" className="btn btn-primary mt-4" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : puzzle ? (
        <PuzzleSession
          key={puzzle.id}
          puzzle={puzzle}
          loading={query.isFetching}
          onNext={() => void query.refetch()}
        />
      ) : (
        <p className="card px-4 py-3 text-lg font-semibold lg:w-[60%] xl:w-2/3" role="status">
          Loading puzzle…
        </p>
      )}
    </>
  );
}

interface SessionProps {
  puzzle: Puzzle;
  loading: boolean;
  onNext: () => void;
}

export function PuzzleSession({ puzzle, loading, onNext }: SessionProps) {
  const [played, setPlayed] = useState<string[]>([]);
  const [result, setResult] = useState<Result>(null);
  const [hint, setHint] = useState(false);
  const [hintUsed, setHintUsed] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [details, setDetails] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));

  const { fen, entries } = useMemo(() => replay(puzzle.fen, played), [puzzle.fen, played]);
  const step = played.length;
  const expected = puzzle.solution[step];
  const startTurn = puzzle.fen.split(" ")[1];
  const orientation: ColorName = startTurn === "b" ? "black" : "white";

  const solved = () => {
    setResult("solved");
    later(onNext, 2500);
  };

  // The board only calls this while interactive, i.e. on your turn before the puzzle ends.
  const onMove = (from: string, to: string, promotion?: Promotion): boolean => {
    const uci = `${from}${to}${promotion ?? ""}`;
    const solutionMove = matchSolution(uci, expected);
    setHint(false);
    setReview(null);

    if (solutionMove) {
      const next = [...played, solutionMove];
      setPlayed(next);
      if (next.length >= puzzle.solution.length) {
        solved();
        return true;
      }
      setResult("correct");
      later(() => {
        const withReply = [...next, puzzle.solution[next.length]!];
        setPlayed(withReply);
        if (withReply.length >= puzzle.solution.length) solved();
      }, 500);
      return true;
    }

    // Wrong: show it briefly, explain it with a v2 review, then reset.
    setPlayed([...played, uci]);
    setResult("wrong");
    api.review(fen, uci).then(setReview, () => {
      /* no review: the "Not the solution" banner is enough */
    });
    later(() => {
      setPlayed([]);
      setResult(null);
    }, 2000);
    return true;
  };

  const arrows: ArrowJSON[] =
    hint && expected ? [{ from: expected.slice(0, 2), to: expected.slice(2, 4), kind: "played" }] : [];
  const turn = fen.split(" ")[1] === "w" ? "White to move" : "Black to move";
  const yourTurn = fen.split(" ")[1] === startTurn;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 lg:w-[60%] xl:w-2/3">
        <p className="card px-4 py-3 text-lg font-semibold" aria-live="polite">
          {turn}
        </p>
        <div className="card mt-4 p-3 sm:p-4">
          <div className="mx-auto max-w-[min(100%,calc(100vh-15rem))]">
            <Board
              fen={fen}
              orientation={orientation}
              interactive={yourTurn && result !== "solved" && result !== "wrong"}
              arrows={arrows}
              lastMove={played.at(-1) ?? puzzle.lastMove}
              onMove={onMove}
              label="Puzzle board"
            />
          </div>
        </div>

        {(result === "solved" || result === "wrong") && (
          <div
            role="status"
            className={`mt-4 rounded p-4 ${
              result === "solved" ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"
            }`}
          >
            {result === "solved"
              ? `Correct! ${hintUsed ? "Hint was used. " : ""}Loading the next puzzle…`
              : "Not the solution. Try again!"}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={onNext} disabled={loading}>
            {loading ? "Loading…" : "New puzzle"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setHint(true);
              setHintUsed(true);
            }}
            disabled={!expected || !yourTurn || result === "solved"}
          >
            Hint
          </button>
        </div>
      </div>

      <div className="min-w-0 space-y-4 lg:w-[40%] xl:w-1/3">
        {review && (
          <section className="card p-4" aria-label="Why that move fails">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Why not that move?
            </h2>
            <ReviewCard review={review} details={details} onMore={() => setDetails((d) => !d)} />
          </section>
        )}
        <section className="card p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Moves</h2>
          <MoveHistory moves={entries} viewPly={entries.at(-1) ? entries.at(-1)!.ply + 1 : 0} />
        </section>
      </div>
    </div>
  );
}
