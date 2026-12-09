import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MoveEntry } from "../api/types";
import { useGameStore } from "../stores/useGameStore";
import { makeReview, makeState } from "../test/fixtures";
import EvalBar from "./EvalBar";
import MoveHistory from "./MoveHistory";
import CoachPanel from "./panel/CoachPanel";
import ReviewCard from "./panel/ReviewCard";

function withQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

beforeEach(() => {
  useGameStore.setState({ tab: "review", details: false, hint: false, glossary: false, error: null });
});

describe("ReviewCard", () => {
  it("shows the key lines and offers the rest behind details", async () => {
    const onMore = vi.fn();
    render(<ReviewCard review={makeReview()} details={false} onMore={onMore} />);
    expect(screen.getByRole("heading", { name: "1.e4!" })).toBeInTheDocument();
    expect(screen.getByText("Best")).toHaveClass("text-good");
    expect(screen.getByText(/You · the position is equal/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: /1 more/ }));
    expect(onMore).toHaveBeenCalled();
  });

  it("puts the problem and the better move first for weak moves", () => {
    const review = makeReview({
      label: "Blunder",
      problem: "It hangs the queen.",
      better: "Better was Nf3.",
    });
    render(<ReviewCard review={review} details={false} onMore={() => {}} />);
    expect(screen.getByText("It hangs the queen.")).toHaveClass("text-bad");
    expect(screen.getByText("Better was Nf3.")).toHaveClass("text-good");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("MoveHistory", () => {
  const moves: MoveEntry[] = [
    { ply: 0, san: "e4", uci: "e2e4", piece: "p", color: "white", label: "Best" },
    { ply: 1, san: "e5", uci: "e7e5", piece: "p", color: "black", label: "Blunder" },
    { ply: 2, san: "Nf3", uci: "g1f3", piece: "n", color: "white", label: "" },
  ];

  it("pairs moves with glyphs and quality marks, and selects a ply on click", async () => {
    const onSelect = vi.fn();
    render(<MoveHistory moves={moves} viewPly={2} onSelect={onSelect} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("♟e5")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("??")).toHaveClass("text-bad");
    expect(screen.getByRole("button", { name: /e5/ })).toHaveAttribute("aria-current", "step");
    await userEvent.click(screen.getByRole("button", { name: "♘Nf3" }));
    expect(onSelect).toHaveBeenCalledWith(3);
  });
});

describe("EvalBar", () => {
  it("exposes White's share as a meter", () => {
    render(<EvalBar cp={0} mate={null} orientation="white" />);
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "50");
  });
});

describe("CoachPanel", () => {
  it("switches tabs with clicks and arrow keys", async () => {
    render(withQuery(<CoachPanel game={makeState()} onSelectPly={() => {}} />));
    expect(screen.getByRole("tab", { name: "Review" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/Every move, yours and your opponent’s/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Position" }));
    expect(screen.getByText(/No clear imbalances/)).toBeInTheDocument();

    screen.getByRole("tab", { name: "Position" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Engine" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No analysis yet.")).toBeInTheDocument();
  });

  it("explains how to enable chat when no LLM is configured", async () => {
    useGameStore.setState({ tab: "chat" });
    render(withQuery(<CoachPanel game={makeState()} onSelectPly={() => {}} />));
    expect(screen.getByText(/The chat needs an LLM/)).toBeInTheDocument();
  });

  it("hides the engine's move behind the hint on your turn", async () => {
    const game = makeState({
      coaching: {
        evalText: "",
        warnings: ["Your knight on c3 is loose."],
        bestText: "The engine likes Nf3.",
        plans: ["Castle and bring a rook to the open file."],
        arrows: [],
        marks: [],
        terms: [],
      },
    });
    render(withQuery(<CoachPanel game={game} onSelectPly={() => {}} />));
    expect(screen.getByText("Your knight on c3 is loose.")).toBeInTheDocument();
    expect(screen.queryByText("The engine likes Nf3.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Show the engine’s move/ }));
    expect(screen.getByText("The engine likes Nf3.")).toBeInTheDocument();
  });
});
