import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EngineRow, Fact, GameState } from "../../api/types";
import { useGameStore } from "../../stores/useGameStore";
import { mockFetch } from "../../test/fetch";
import { makeReview, makeState } from "../../test/fixtures";
import ChatTab from "./ChatTab";
import CoachPanel from "./CoachPanel";

function withQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}
const panel = (game: GameState) => render(withQuery(<CoachPanel game={game} onSelectPly={() => {}} />));

const row = (rank: number): EngineRow => ({
  rank,
  move: `M${rank}`,
  uci: "e2e4",
  score: "+0.10",
  lossCp: rank * 10,
  isBest: rank === 1,
  isChosen: false,
  pv: "",
  pvSan: "",
  comment: "",
});
const fact = (i: number, goodFor: Fact["goodFor"] = null): Fact => ({
  category: "space",
  text: `Fact number ${i}.`,
  goodFor,
  squares: [],
  terms: i === 0 ? ["outpost"] : [],
});
const coaching = {
  evalText: "",
  warnings: ["Your knight on f3 is pinned."],
  bestText: "The engine likes Nc3.",
  plans: ["Castle short.", "Push the d-pawn."],
  arrows: [],
  marks: [],
  terms: [],
};

beforeEach(() =>
  useGameStore.setState({ tab: "review", details: false, hint: false, glossary: false, error: null }),
);
afterEach(() => vi.unstubAllGlobals());

describe("ChatTab edge cases", () => {
  const chatGame = (over: Partial<GameState> = {}) => makeState({ chatEnabled: true, ...over });

  it("keeps the question when sending fails", async () => {
    mockFetch({}); // every route 404s
    render(<ChatTab game={chatGame()} inputId="q" />);
    const input = screen.getByLabelText("Ask about this position");
    await userEvent.type(input, "Why?{Enter}");
    await waitFor(() => expect(useGameStore.getState().error).not.toBeNull());
    expect(input).toHaveValue("Why?");
  });

  it("leaves the box with Escape so shortcuts work again", async () => {
    render(<ChatTab game={chatGame()} inputId="q" />);
    const input = screen.getByLabelText("Ask about this position");
    await userEvent.type(input, "a{Escape}");
    expect(input).not.toHaveFocus();
  });

  it("ignores an example click while the coach is still answering", async () => {
    const calls = mockFetch({ "POST /api/chat": chatGame() });
    render(<ChatTab game={chatGame({ chatBusy: true })} inputId="q" />);
    await userEvent.click(screen.getByRole("button", { name: "What is the plan here?" }));
    expect(calls).toHaveLength(0);
  });

  it("drops an answer that has no question before it", () => {
    render(<ChatTab game={chatGame({ chat: [{ role: "assistant", text: "Orphan answer." }] })} inputId="q" />);
    expect(screen.queryByText("Orphan answer.")).not.toBeInTheDocument();
  });
});

describe("CoachPanel tabs", () => {
  it("moves between tabs with the arrow keys and ignores other keys", async () => {
    panel(makeState());
    const review = screen.getByRole("tab", { name: /Review/ });
    review.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Position/ })).toHaveFocus();
    expect(useGameStore.getState().tab).toBe("position");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}"); // wraps to the last tab
    expect(useGameStore.getState().tab).toBe("chat");
    await userEvent.keyboard("{ArrowDown}");
    expect(useGameStore.getState().tab).toBe("chat");
  });
});

describe("EngineTab details", () => {
  it("shows three lines, or six with details", () => {
    useGameStore.setState({ tab: "engine" });
    const game = makeState({ rows: [1, 2, 3, 4, 5, 6, 7].map(row) });
    const { unmount } = panel(game);
    expect(screen.getByText("M3")).toBeInTheDocument();
    expect(screen.queryByText("M4")).not.toBeInTheDocument();
    unmount();
    useGameStore.setState({ details: true });
    panel(game);
    expect(screen.getByText("M6")).toBeInTheDocument();
    expect(screen.queryByText("M7")).not.toBeInTheDocument();
  });
});

describe("PositionTab edge cases", () => {
  it("falls back to White and Black for an imported game without names", () => {
    useGameStore.setState({ tab: "position" });
    panel(makeState({ analysisMode: true, headers: {}, facts: [fact(0, "white")] }));
    expect(screen.getByText(/is good for/).textContent).toMatch(/good for White, red for Black/);
  });

  it("hides facts past five behind a 'more' button that turns on details", async () => {
    useGameStore.setState({ tab: "position" });
    panel(makeState({ facts: [0, 1, 2, 3, 4, 5, 6].map((i) => fact(i)) }));
    expect(screen.queryByText("Fact number 5.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /2 more/ }));
    expect(useGameStore.getState().details).toBe(true);
    expect(screen.getByText("Fact number 6.")).toBeInTheDocument();
  });

  it("defines the facts' terms when the glossary is on", async () => {
    mockFetch({ "GET /api/glossary": { outpost: "A square the enemy pawns can't attack." } });
    useGameStore.setState({ tab: "position", glossary: true });
    panel(makeState({ facts: [fact(0)] }));
    expect(await screen.findByText(/enemy pawns can't attack/)).toBeInTheDocument();
  });
});

describe("ReviewTab edge cases", () => {
  it("marks good and bad changes for screen readers", () => {
    useGameStore.setState({ details: true });
    panel(makeState({ viewPly: 1, review: makeReview({ points: ["+ Now: Bishop pair.", "- Weak d5 square.", "Plain point."] }) }));
    expect(screen.getByText("Bishop pair.").closest("li")).toHaveTextContent("Good change: Bishop pair.");
    expect(screen.getByText("Weak d5 square.").closest("li")).toHaveTextContent("Bad change: Weak d5 square.");
    expect(screen.getByText("Plain point.").closest("li")).not.toHaveTextContent("change:");
  });

  it("opens details from the review card's 'more' button", async () => {
    panel(makeState({ viewPly: 1, review: makeReview() }));
    await userEvent.click(screen.getByRole("button", { name: /more/ }));
    expect(useGameStore.getState().details).toBe(true);
  });

  it("shows a notice with only a narrative, and a fully reviewed summary without a count", () => {
    const side = { side: "You", inaccuracies: 0, mistakes: 0, blunders: 0 };
    panel(
      makeState({
        status: "Game over.",
        narrative: "Draw by repetition.",
        summary: { reviewed: 4, total: 4, white: side, black: { ...side, side: "Tutor" }, turningPoints: [] },
      }),
    );
    expect(screen.getByText("Draw by repetition.")).toBeInTheDocument();
    expect(screen.getByText("Game summary")).toBeInTheDocument();
  });

  it("coaches only on your turn, with every plan when details are on", () => {
    const { unmount } = panel(makeState({ isHumanTurn: false, coaching }));
    expect(screen.queryByText("Your turn")).not.toBeInTheDocument();
    unmount();
    useGameStore.setState({ details: true });
    panel(makeState({ coaching }));
    expect(screen.getByText("Your knight on f3 is pinned.")).toBeInTheDocument();
    expect(screen.getByText("Push the d-pawn.")).toBeInTheDocument();
  });
});
