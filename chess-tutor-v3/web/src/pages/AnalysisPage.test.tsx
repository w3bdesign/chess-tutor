import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameState } from "../api/types";
import { useGameStore } from "../stores/useGameStore";
import { mockFetch } from "../test/fetch";
import { makeReview, makeState } from "../test/fixtures";
import AnalysisPage from "./AnalysisPage";

function renderPage(game: GameState | null = makeState()) {
  useGameStore.setState({
    game,
    connection: "open",
    error: null,
    tab: "review",
    details: false,
    hint: false,
    glossary: false,
    flipped: false,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AnalysisPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const square = (sq: string) => document.getElementById(`chess-board-square-${sq}`)!;

beforeEach(() => {
  // jsdom has no layout; dialogs still need these methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => vi.unstubAllGlobals());

describe("AnalysisPage", () => {
  it("shows the matchup, evaluation and status", () => {
    renderPage(makeState({ status: "Coaching your move...", thinking: true }));
    expect(screen.getByRole("heading", { name: "Chess Tutor" })).toBeInTheDocument();
    expect(screen.getByText("You (white) vs Tutor")).toBeInTheDocument();
    expect(screen.getByText("The position is equal (+0.2)")).toBeInTheDocument();
    expect(screen.getByText("Coaching your move...")).toBeInTheDocument();
  });

  it("says when the connection to the tutor is down", () => {
    renderPage();
    act(() => useGameStore.setState({ connection: "closed" }));
    expect(screen.getByText("Lost connection, retrying…")).toBeInTheDocument();
  });

  it("plays a move by clicking two squares", async () => {
    const calls = mockFetch({ "POST /api/move": makeState({ totalPly: 1 }) });
    renderPage();
    await act(async () => square("e2").click());
    await act(async () => square("e4").click());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: "/api/move", body: { from: "e2", to: "e4" } });
    expect(useGameStore.getState().game?.totalPly).toBe(1);
  });

  it("asks 'what if?' on right-click of a legal target", async () => {
    const calls = mockFetch({ "POST /api/whatif": makeState({ headline: "What if Nf3?" }) });
    renderPage();
    await act(async () => square("g1").click());
    await act(async () => {
      square("f3").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    });
    await waitFor(() => expect(calls[0]).toMatchObject({ url: "/api/whatif", body: { from: "g1", to: "f3" } }));
  });

  it("browses with buttons and keys", async () => {
    // The server answers with a mid-game view, so every browse button stays enabled.
    const calls = mockFetch({ "POST /api/view": makeState({ totalPly: 4, viewPly: 2, atLatest: false }) });
    renderPage(makeState({ totalPly: 4, viewPly: 4, atLatest: true }));
    expect(screen.getByRole("button", { name: /Next move/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Previous move/ }));
    await userEvent.click(screen.getByRole("button", { name: /First move/ }));
    expect(screen.getByRole("button", { name: /Next move/ })).toBeEnabled();
    await userEvent.keyboard("{ArrowLeft}{Home}{End}");
    expect(calls.map((c) => c.body)).toEqual([
      { delta: -1 },
      { ply: 0 },
      { delta: -1 },
      { ply: 0 },
      { ply: 4 },
    ]);
  });

  it("switches tabs and toggles hint, details, glossary and flip from the keyboard", async () => {
    mockFetch({ "GET /api/glossary": {} });
    renderPage();
    await userEvent.keyboard("2");
    expect(screen.getByRole("tab", { name: "Position" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("3");
    expect(screen.getByRole("tab", { name: "Engine" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Tab}");
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("1hdg");
    const s = useGameStore.getState();
    expect([s.tab, s.hint, s.details, s.glossary]).toEqual(["review", true, true, true]);
    await userEvent.keyboard("f");
    expect(useGameStore.getState().flipped).toBe(true);
    expect(screen.getByRole("meter")).toBeInTheDocument();
  });

  it("ignores shortcuts while typing and with modifier keys", async () => {
    renderPage(makeState({ chatEnabled: true }));
    await userEvent.keyboard("c"); // opens chat and focuses the input
    await waitFor(() => expect(screen.getByLabelText("Ask about this position")).toHaveFocus());
    await userEvent.keyboard("h2");
    expect(useGameStore.getState().hint).toBe(false);
    expect(useGameStore.getState().tab).toBe("chat");
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("{Control>}h{/Control}");
    expect(useGameStore.getState().hint).toBe(false);
  });

  it("confirms before resigning a game in progress", async () => {
    const calls = mockFetch({ "POST /api/new": makeState() });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPage(makeState({ totalPly: 2 }));
    await userEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(calls).toHaveLength(0);
    await userEvent.keyboard("n");
    expect(confirm).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(calls[0]).toMatchObject({ url: "/api/new", body: { color: "white" } }));
  });

  it("imports a pasted PGN through the dialog", async () => {
    const imported = makeState({ analysisMode: true, headers: { White: "Alice", Black: "Bob" } });
    const calls = mockFetch({ "POST /api/pgn/import": imported });
    renderPage();
    await userEvent.keyboard("i");
    const dialog = screen.getByRole("dialog", { name: "Import a game" });
    const submit = within(dialog).getByRole("button", { name: "Review game" });
    expect(submit).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText("Or paste PGN"), "1. e4 e5");
    await userEvent.click(submit);
    await waitFor(() => expect(calls[0]).toMatchObject({ url: "/api/pgn/import", body: "1. e4 e5" }));
    expect(await screen.findByText("Alice – Bob")).toBeInTheDocument();
  });

  it("shows the server's message when an import fails", async () => {
    mockFetch({});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ detail: "No game found in the PGN." }), { status: 422 })),
    );
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Import PGN" }));
    await userEvent.type(screen.getByLabelText("Or paste PGN"), "nonsense");
    await userEvent.click(screen.getByRole("button", { name: "Review game" }));
    await waitFor(() => expect(useGameStore.getState().error).toBe("No game found in the PGN."));
    expect(screen.getByRole("dialog", { name: "Import a game" })).toBeInTheDocument();
  });

  it("exports the annotated PGN as a download", async () => {
    mockFetch({ "GET /api/pgn/export": '[Event "Chess Tutor game"]\n\n1. e4 *' });
    const createObjectURL = vi.fn(() => "blob:pgn");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage(makeState({ totalPly: 1 }));
    await userEvent.click(screen.getByRole("button", { name: "Export PGN" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(await blob.text()).toContain("1. e4");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:pgn");
  });

  it("offers 'play from here' while browsing", async () => {
    const calls = mockFetch({ "POST /api/play-from-here": makeState() });
    renderPage(makeState({ canPlayFromHere: true, review: makeReview() }));
    await userEvent.click(screen.getByRole("button", { name: "Play from here" }));
    await waitFor(() => expect(calls[0]?.url).toBe("/api/play-from-here"));
  });

  it("shows Lichess clocks and the imported game's players", () => {
    renderPage(makeState({ clocks: { you: "29:41", opponent: "30:00" }, opponent: "maia5" }));
    expect(screen.getByText(/29:41 · 30:00/)).toBeInTheDocument();
    expect(screen.getByText(/vs maia5/)).toBeInTheDocument();
  });

  it("waits for the first state before rendering the panel", () => {
    renderPage(null);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.getByText("Waiting for analysis")).toBeInTheDocument();
  });
});
