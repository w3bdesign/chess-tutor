import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameState } from "../../api/types";
import { useGameStore } from "../../stores/useGameStore";
import { mockFetch } from "../../test/fetch";
import { makeReview, makeState } from "../../test/fixtures";
import ChatTab from "./ChatTab";
import CoachPanel from "./CoachPanel";
import Glossary from "./Glossary";

function withQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

const panel = (game: GameState) => render(withQuery(<CoachPanel game={game} onSelectPly={() => {}} />));

beforeEach(() =>
  useGameStore.setState({ tab: "review", details: false, hint: false, glossary: false, error: null }),
);
afterEach(() => vi.unstubAllGlobals());

describe("ChatTab", () => {
  const chatGame = (over: Partial<GameState> = {}) => makeState({ chatEnabled: true, ...over });

  it("sends a typed question and clears the box", async () => {
    const calls = mockFetch({ "POST /api/chat": chatGame({ chatBusy: true }) });
    render(<ChatTab game={chatGame()} inputId="q" />);
    const input = screen.getByLabelText("Ask about this position");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    await userEvent.type(input, "Which piece should I improve?{Enter}");
    await waitFor(() => expect(calls[0]?.body).toEqual({ question: "Which piece should I improve?" }));
    expect(input).toHaveValue("");
  });

  it("sends an example question with one click", async () => {
    const calls = mockFetch({ "POST /api/chat": chatGame() });
    render(<ChatTab game={chatGame()} inputId="q" />);
    await userEvent.click(screen.getByRole("button", { name: "What is the plan here?" }));
    await waitFor(() => expect(calls[0]?.body).toEqual({ question: "What is the plan here?" }));
  });

  it("shows answers newest first, cleaned and marked as the AI coach", () => {
    const game = chatGame({
      chat: [
        { role: "user", text: "First?" },
        { role: "assistant", text: "**Castle** soon [F2]." },
        { role: "user", text: "Second?" },
      ],
      chatBusy: true,
    });
    render(<ChatTab game={game} inputId="q" />);
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Second?");
    expect(items[0]).toHaveTextContent("Thinking…");
    expect(items[1]).toHaveTextContent("Castle soon.");
    expect(items[1]).not.toHaveTextContent("[F2]");
    expect(items[1]).toHaveTextContent("AI coach · based on the engine lines and computed facts");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });
});

describe("Glossary", () => {
  it("defines only the known terms, once each", async () => {
    mockFetch({ "GET /api/glossary": { outpost: "A protected square.", "bishop pair": "Both bishops." } });
    render(withQuery(<Glossary terms={["outpost", "outpost", "unknown"]} />));
    expect(await screen.findByText("Outpost:")).toBeInTheDocument();
    expect(screen.getByText("A protected square.")).toBeInTheDocument();
    expect(screen.queryByText("Bishop pair:")).not.toBeInTheDocument();
  });
});

describe("ReviewTab", () => {
  it("shows notices, the game summary and turning points", async () => {
    useGameStore.setState({ details: true });
    const blunder = makeReview({ ply: 8, number: "5.", san: "Nxf7", label: "Blunder", side: "Alice", winDrop: 0.4 });
    panel(
      makeState({
        analysisMode: true,
        viewPly: 9,
        status: "Game over.",
        headline: "Black wins.",
        narrative: "Checkmate on f3.",
        review: makeReview({ ply: 8, san: "Nf3#", label: "Checkmate" }),
        previousReview: blunder,
        summary: {
          reviewed: 10,
          total: 14,
          white: { side: "Alice", inaccuracies: 1, mistakes: 0, blunders: 1 },
          black: { side: "Bob", inaccuracies: 0, mistakes: 2, blunders: 0 },
          turningPoints: [blunder],
        },
      }),
    );
    expect(screen.getByText("Black wins.")).toBeInTheDocument();
    expect(screen.getByText("Checkmate on f3.")).toBeInTheDocument();
    expect(screen.getByText("Game summary (10/14 reviewed)")).toBeInTheDocument();
    expect(screen.getByText(/Turning point: 5.Nxf7\?\? Blunder \(Alice\)/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1.Nf3#" })).toBeInTheDocument();
  });

  it("says the last move is still being analysed", () => {
    panel(makeState({ viewPly: 3, totalPly: 3 }));
    expect(screen.getByRole("status")).toHaveTextContent("Analysing the last move…");
  });
});

describe("PositionTab", () => {
  it("colours facts by who they help and shows both sides' plans with details", async () => {
    useGameStore.setState({ tab: "position", details: true });
    panel(
      makeState({
        facts: [
          { category: "space", text: "White has more space.", goodFor: "white", squares: [], terms: [] },
          { category: "files", text: "Black owns the c-file.", goodFor: "black", squares: [], terms: [] },
          { category: "material", text: "Material is level.", goodFor: null, squares: [], terms: [] },
        ],
        plans: {
          white: [{ text: "Expand on the kingside.", squares: [] }],
          black: [{ text: "Double rooks on c.", squares: [] }],
        },
      }),
    );
    expect(screen.getByText("White has more space.").closest("li")).toHaveClass("text-good");
    expect(screen.getByText("Black owns the c-file.").closest("li")).toHaveClass("text-bad");
    expect(screen.getByText("Material is level.").closest("li")).toHaveClass("text-slate-700");
    expect(screen.getByText("Plan ideas for you")).toBeInTheDocument();
    expect(screen.getByText("Plan ideas for Tutor")).toBeInTheDocument();
  });

  it("names the players in an imported game", () => {
    useGameStore.setState({ tab: "position" });
    panel(
      makeState({
        analysisMode: true,
        turn: "black",
        headers: { White: "Alice", Black: "Bob" },
        plans: { white: [], black: [{ text: "Break with ...d5.", squares: [] }] },
      }),
    );
    expect(screen.getByText("Plan ideas for Bob")).toBeInTheDocument();
  });
});

describe("EngineTab", () => {
  it("lists candidate lines with the loss against the best move", () => {
    useGameStore.setState({ tab: "engine" });
    panel(
      makeState({
        rows: [
          { rank: 1, move: "Nf3", uci: "g1f3", score: "+0.30", lossCp: 0, isBest: true, isChosen: false, pv: "", pvSan: "Nf3 Nc6 Bb5", comment: "" },
          { rank: 2, move: "d4", uci: "d2d4", score: "+0.10", lossCp: 20, isBest: false, isChosen: false, pv: "d2d4", pvSan: "", comment: "" },
        ],
      }),
    );
    expect(screen.getByText("Nf3")).toHaveClass("text-good");
    expect(screen.getByText("(−0.20)")).toBeInTheDocument();
    expect(screen.getByText("Nf3 Nc6 Bb5")).toBeInTheDocument();
    expect(screen.getByText("d2d4")).toBeInTheDocument();
  });
});

describe("EngineTab without lines", () => {
  it("explains that a finished game has nothing to analyse", () => {
    useGameStore.setState({ tab: "engine" });
    panel(makeState({ eval: { cp: null, mate: null, words: "White wins by checkmate" } }));
    expect(screen.getByText("No moves to analyse: white wins by checkmate.")).toBeInTheDocument();
  });
});

describe("CoachPanel toggles", () => {
  it("toggles details and glossary from the header", async () => {
    mockFetch({ "GET /api/glossary": {} });
    panel(makeState());
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    await userEvent.click(screen.getByRole("button", { name: "Glossary" }));
    expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Glossary" })).toHaveAttribute("aria-pressed", "true");
  });
});
