import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import type { Puzzle } from "../api/types";
import { mockFetch } from "../test/fetch";
import { makeReview } from "../test/fixtures";
import PuzzlesPage, { PuzzleSession } from "./PuzzlesPage";

const square = (sq: string) => document.getElementById(`puzzle-board-square-${sq}`)!;
const click = async (sq: string) => act(async () => square(sq).click());

// Black to move: ...Qh4 attacks, White answers g3, and the puzzle ends on the reply.
const BLACK_PUZZLE: Puzzle = {
  id: "b1",
  fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/5P2/PPPP2PP/RNBQKBNR b KQkq - 0 2",
  solution: ["d8h4", "g2g3"],
  rating: null,
  themes: [],
  lastMove: "f2f3",
  url: "https://lichess.org/training/b1",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("PuzzleSession edge cases", () => {
  it("plays from Black's side and finishes on the opponent's reply", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onNext = vi.fn();
    render(<PuzzleSession puzzle={BLACK_PUZZLE} loading={false} onNext={onNext} />);
    expect(screen.getByText("Black to move")).toBeInTheDocument();
    expect(document.querySelector("[data-square]")?.getAttribute("data-square")).toBe("h1");
    await click("d8");
    await click("h4");
    await act(async () => vi.advanceTimersByTime(600)); // the reply
    expect(screen.getByText(/Correct!/)).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(2600));
    expect(onNext).toHaveBeenCalledOnce();
  });

  it("resets a wrong move after two seconds, even if the review fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const review = vi.spyOn(api, "review").mockRejectedValue(new Error("engine down"));
    render(<PuzzleSession puzzle={BLACK_PUZZLE} loading={false} onNext={() => {}} />);
    await click("d8");
    await click("e7");
    expect(screen.getByText(/Not the solution/)).toBeInTheDocument();
    await waitFor(() => expect(review).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "Why that move fails" })).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(2100));
    expect(screen.queryByText(/Not the solution/)).not.toBeInTheDocument();
    expect(screen.getByText("Black to move")).toBeInTheDocument(); // back to the start
    expect(screen.queryByRole("button", { name: "♛Qe7" })).not.toBeInTheDocument();
  });

  it("expands the wrong-move review with its 'more' button", async () => {
    vi.spyOn(api, "review").mockResolvedValue(
      makeReview({ points: ["One.", "Two.", "Three.", "Four."], problem: "", better: "" }),
    );
    render(<PuzzleSession puzzle={BLACK_PUZZLE} loading={false} onNext={() => {}} />);
    await click("d8");
    await click("e7");
    const more = await screen.findByRole("button", { name: /2 more/ });
    expect(screen.queryByText("Four.")).not.toBeInTheDocument();
    await userEvent.click(more);
    expect(screen.getByText("Four.")).toBeInTheDocument();
  });

  it("disables 'New puzzle' while the next one loads", () => {
    render(<PuzzleSession puzzle={BLACK_PUZZLE} loading onNext={() => {}} />);
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled();
  });
});

describe("PuzzlesPage edge cases", () => {
  it("shows an unknown rating and fetches another puzzle on request", async () => {
    const calls = mockFetch({ "GET /api/puzzle?angle=mix&difficulty=normal": BLACK_PUZZLE });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PuzzlesPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Rating \?/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New puzzle" }));
    await waitFor(() => expect(calls).toHaveLength(2));
  });
});
