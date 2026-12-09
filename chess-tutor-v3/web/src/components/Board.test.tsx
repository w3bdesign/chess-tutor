import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import Board from "./Board";

const PROMO_FEN = "8/P6k/8/8/8/8/8/K7 w - - 0 1";
const sq = (s: string) => document.getElementById(`chess-board-square-${s}`)!;
const click = (s: string) => act(async () => sq(s).click());

describe("Board", () => {
  it("asks which piece to promote to", async () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO_FEN} orientation="white" interactive onMove={onMove} />);
    await click("a7");
    await click("a8");
    const dialog = screen.getByRole("dialog", { name: "Promote pawn to" });
    expect(screen.getByRole("button", { name: "Queen" })).toHaveFocus();
    expect(onMove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Knight" }));
    expect(onMove).toHaveBeenCalledWith("a7", "a8", "n");
    expect(dialog).not.toBeInTheDocument();
  });

  it("cancels the promotion with Escape or a click outside", async () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO_FEN} orientation="white" interactive onMove={onMove} />);
    await click("a7");
    await click("a8");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await click("a8"); // the pawn stays selected, so the picker can reopen

    await userEvent.click(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("selects only your own pieces and ignores clicks when not interactive", async () => {
    const onMove = vi.fn(() => true);
    const { rerender } = render(<Board fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" orientation="white" interactive onMove={onMove} />);
    await click("e7"); // Black's pawn: not selectable on White's turn
    await click("e5");
    expect(onMove).not.toHaveBeenCalled();
    await click("e2");
    await click("e2"); // clicking again deselects
    await click("e4");
    expect(onMove).not.toHaveBeenCalled();
    rerender(<Board fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" orientation="white" interactive={false} onMove={onMove} />);
    await click("e2");
    await click("e4");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("shows an empty board instead of crashing on an unreadable position", () => {
    render(<Board fen="not-a-fen" orientation="black" interactive onMove={() => true} checkSquare="e1" lastMove="e2e4" marks={["d4"]} />);
    expect(screen.getByRole("region", { name: "Chess board" })).toBeInTheDocument();
    expect(document.querySelector("[id^='chess-board-piece-']")).toBeNull();
  });
});
