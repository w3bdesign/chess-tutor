import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import { mockFetch } from "../test/fetch";
import type { Puzzle } from "../api/types";
import { makeReview } from "../test/fixtures";
import { PuzzleSession } from "./PuzzlesPage";

// Scholar's-mate setup: White to play Qxf7#.
const PUZZLE: Puzzle = {
  id: "t1",
  fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
  solution: ["h5f7"],
  rating: 600,
  themes: ["mateIn1"],
  lastMove: "g8f6",
  url: "https://lichess.org/training/t1",
};

const square = (sq: string) => document.getElementById(`puzzle-board-square-${sq}`)!;
const click = async (sq: string) => act(async () => square(sq).click());

afterEach(() => vi.restoreAllMocks());

describe("PuzzleSession", () => {
  it("accepts the solution and asks for the next puzzle", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onNext = vi.fn();
    render(<PuzzleSession puzzle={PUZZLE} loading={false} onNext={onNext} />);
    expect(screen.getByText("White to move")).toBeInTheDocument();
    await click("h5");
    await click("f7");
    expect(await screen.findByText(/Correct!/)).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(2600));
    expect(onNext).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("explains a wrong move with a v2 review", async () => {
    const review = vi
      .spyOn(api, "review")
      .mockResolvedValue(makeReview({ san: "Qxe5+", label: "Blunder", problem: "It drops the queen." }));
    render(<PuzzleSession puzzle={PUZZLE} loading={false} onNext={() => {}} />);
    await click("h5");
    await click("e5");
    expect(await screen.findByText(/Not the solution/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("It drops the queen.")).toBeInTheDocument());
    expect(review).toHaveBeenCalledWith(PUZZLE.fen, "h5e5");
  });

  it("shows the hint arrow's move and flags that a hint was used", async () => {
    render(<PuzzleSession puzzle={PUZZLE} loading={false} onNext={() => {}} />);
    await act(async () => screen.getByRole("button", { name: "Hint" }).click());
    await click("h5");
    await click("f7");
    expect(await screen.findByText(/Hint was used/)).toBeInTheDocument();
  });
});

describe("PuzzlesPage", () => {
  const renderPage = async () => {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const { default: PuzzlesPage } = await import("./PuzzlesPage");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <PuzzlesPage />
      </QueryClientProvider>,
    );
  };

  afterEach(() => vi.unstubAllGlobals());

  it("loads a puzzle and shows its rating and themes", async () => {
    mockFetch({ "GET /api/puzzle?angle=mix&difficulty=normal": PUZZLE });
    await renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Loading puzzle…");
    expect(await screen.findByText(/Rating 600 · Mate in 1 ·/)).toBeInTheDocument();
    expect(screen.getByText("White to move")).toBeInTheDocument();
  });

  it("explains why no puzzle could be loaded and retries", async () => {
    const calls = mockFetch({});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push({ method: "GET", url, body: undefined });
        return new Response(JSON.stringify({ detail: "Lichess is limiting puzzle requests. Wait a minute and try again." }), { status: 429 });
      }),
    );
    await renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Wait a minute");
    await act(async () => screen.getByRole("button", { name: "Try again" }).click());
    await waitFor(() => expect(calls.length).toBe(2));
  });
});

describe("PuzzleSession with an opponent reply", () => {
  // A 3-ply line: you play e4, the opponent answers e5, you finish with Nf3.
  const LINE: Puzzle = {
    id: "t2",
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    solution: ["e2e4", "e7e5", "g1f3"],
    rating: 900,
    themes: [],
    lastMove: null,
    url: "https://lichess.org/training/t2",
  };

  it("plays the opponent's reply, then accepts the finishing move", async () => {
    const onNext = vi.fn();
    render(<PuzzleSession puzzle={LINE} loading={false} onNext={onNext} />);
    await click("e2");
    await click("e4");
    expect(screen.getByText("Black to move")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("White to move")).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByRole("button", { name: "♟e5" })).toBeInTheDocument(); // reply is in the move list
    await click("g1");
    await click("f3");
    expect(await screen.findByText(/Correct!/)).toBeInTheDocument();
  });
});
