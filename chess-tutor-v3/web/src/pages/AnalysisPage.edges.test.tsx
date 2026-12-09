import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameState } from "../api/types";
import { useGameStore } from "../stores/useGameStore";
import { mockFetch } from "../test/fetch";
import { makeState } from "../test/fixtures";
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

const BROWSING = makeState({ totalPly: 4, viewPly: 2, atLatest: false });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AnalysisPage edge cases", () => {
  it("steps forward and jumps to the latest move with the buttons and the → key", async () => {
    const calls = mockFetch({ "POST /api/view": BROWSING });
    renderPage(BROWSING);
    await userEvent.click(screen.getByRole("button", { name: /Next move/ }));
    await userEvent.click(screen.getByRole("button", { name: /Latest move/ }));
    await userEvent.keyboard("{ArrowRight}");
    expect(calls.map((c) => c.body)).toEqual([{ delta: 1 }, { ply: 4 }, { delta: 1 }]);
  });

  it("leaves → to the tab list when a tab has focus", async () => {
    const calls = mockFetch({ "POST /api/view": BROWSING });
    renderPage(BROWSING);
    screen.getByRole("tab", { name: "Review" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(useGameStore.getState().tab).toBe("position");
    expect(calls).toHaveLength(0);
  });

  it("goes back a tab with Shift+Tab, wrapping to Chat", async () => {
    renderPage();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(useGameStore.getState().tab).toBe("chat");
  });

  it("flips the board with the button, from Black's side too", async () => {
    renderPage(makeState({ humanColor: "black" }));
    // Black at the bottom: the board starts from h1 in the top-left.
    const boardFirstSquare = () => document.querySelector("[data-square]")?.getAttribute("data-square");
    expect(boardFirstSquare()).toBe("h1");
    await userEvent.click(screen.getByRole("button", { name: "Flip" }));
    expect(useGameStore.getState().flipped).toBe(true);
    expect(boardFirstSquare()).toBe("a8");
  });

  it("starts a new game without asking before the first state arrives", async () => {
    const calls = mockFetch({ "POST /api/new": makeState() });
    const confirm = vi.spyOn(window, "confirm");
    renderPage(null);
    await userEvent.keyboard("n");
    await waitFor(() => expect(calls[0]).toMatchObject({ url: "/api/new", body: { color: "white" } }));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("exports with the E key and shows an error when that fails", async () => {
    mockFetch({}); // 404
    renderPage(makeState({ totalPly: 1 }));
    await userEvent.keyboard("e");
    await waitFor(() => expect(useGameStore.getState().error).toBe("not found"));
  });

  it("names an imported game's players White and Black when the PGN has no names", () => {
    renderPage(makeState({ analysisMode: true, headers: {} }));
    expect(screen.getByText("White – Black")).toBeInTheDocument();
  });

  it("jumps to a move chosen in the Engine tab's move list", async () => {
    const calls = mockFetch({ "POST /api/view": BROWSING });
    renderPage(
      makeState({
        totalPly: 2,
        viewPly: 2,
        moves: [
          { ply: 0, san: "e4", uci: "e2e4", color: "white", piece: "p", label: "" },
          { ply: 1, san: "e5", uci: "e7e5", color: "black", piece: "p", label: "" },
        ],
      }),
    );
    await userEvent.keyboard("3");
    await userEvent.click(screen.getByRole("button", { name: "♙e4" }));
    await waitFor(() => expect(calls[0]?.body).toEqual({ ply: 1 }));
  });

  it("loads a PGN file into the import box", async () => {
    renderPage();
    await userEvent.keyboard("i");
    const dialog = screen.getByRole("dialog", { name: "Import a game" });
    const input = within(dialog).getByLabelText("PGN file");
    await userEvent.upload(input, new File(["1. d4 d5"], "game.pgn", { type: "text/plain" }));
    await waitFor(() => expect(within(dialog).getByLabelText("Or paste PGN")).toHaveValue("1. d4 d5"));
    fireEvent.change(input, { target: { files: [] } }); // picker cancelled: keep the text
    expect(within(dialog).getByLabelText("Or paste PGN")).toHaveValue("1. d4 d5");
  });
});
