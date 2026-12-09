import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Puzzle } from "../api/types";
import { mockFetch } from "../test/fetch";
import PuzzlesPage from "./PuzzlesPage";

const puzzle = (id: string): Puzzle => ({
  id,
  fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
  solution: ["h5f7"],
  rating: 1450,
  themes: ["mateIn1", "short", "advancedPawn"],
  lastMove: "g8f6",
  url: `https://lichess.org/training/${id}`,
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PuzzlesPage />
    </QueryClientProvider>,
  );

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("PuzzlesPage filters", () => {
  it("shows readable themes, a Lichess link and the opponent's last move", async () => {
    mockFetch({ "GET /api/puzzle?angle=mix&difficulty=normal": puzzle("a1") });
    renderPage();
    expect(await screen.findByText(/Rating 1450 · Mate in 1, Short, Advanced pawn ·/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lichess #a1" })).toHaveAttribute(
      "href",
      "https://lichess.org/training/a1",
    );
    // react-chessboard paints squareStyles on a layer inside the square.
    const highlighted = (sq: string) =>
      document.getElementById(`puzzle-board-square-${sq}`)!.querySelector("[style*='250, 204, 21']") !== null;
    expect(["g8", "f6", "e2"].map(highlighted)).toEqual([true, true, false]);
  });

  it("fetches a puzzle for the chosen theme and difficulty, and remembers the choice", async () => {
    const calls = mockFetch({
      "GET /api/puzzle?angle=mix&difficulty=normal": puzzle("a1"),
      "GET /api/puzzle?angle=fork&difficulty=normal": puzzle("f1"),
      "GET /api/puzzle?angle=fork&difficulty=hardest": puzzle("f2"),
    });
    renderPage();
    await screen.findByRole("link", { name: "Lichess #a1" });

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Fork");
    await screen.findByRole("link", { name: "Lichess #f1" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Difficulty" }), "Hardest");
    await screen.findByRole("link", { name: "Lichess #f2" });

    expect(calls.map((c) => c.url)).toEqual([
      "/api/puzzle?angle=mix&difficulty=normal",
      "/api/puzzle?angle=fork&difficulty=normal",
      "/api/puzzle?angle=fork&difficulty=hardest",
    ]);
    expect(JSON.parse(localStorage.getItem("chess-tutor:puzzle-filters")!)).toEqual({
      angle: "fork",
      difficulty: "hardest",
    });
  });

  it("starts from the remembered choice", async () => {
    localStorage.setItem("chess-tutor:puzzle-filters", JSON.stringify({ angle: "endgame", difficulty: "easier" }));
    const calls = mockFetch({ "GET /api/puzzle?angle=endgame&difficulty=easier": puzzle("e1") });
    renderPage();
    await screen.findByRole("link", { name: "Lichess #e1" });
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveValue("endgame");
    expect(screen.getByRole("combobox", { name: "Difficulty" })).toHaveValue("easier");
    await waitFor(() => expect(calls).toHaveLength(1));
  });
});
