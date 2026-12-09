// Drag and drop can't be simulated in jsdom, so this file swaps react-chessboard
// for a stub that records the options Board passes, and calls the handlers directly.
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChessboardOptions } from "react-chessboard";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Board from "./Board";

let options: ChessboardOptions;
vi.mock("react-chessboard", () => ({
  Chessboard: (props: { options: ChessboardOptions }) => {
    options = props.options;
    return <div data-testid="board" />;
  },
}));

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BLACK_PROMO = "k7/8/8/8/8/8/p7/7K b - - 0 1";
const piece = { pieceType: "wP" };
const drag = (square: string | null) =>
  options.canDragPiece!({ isSparePiece: false, piece, square });
const drop = (sourceSquare: string, targetSquare: string | null) => {
  let result: boolean | undefined;
  act(() => {
    result = options.onPieceDrop!({
      piece: { ...piece, isSparePiece: false, position: sourceSquare },
      sourceSquare,
      targetSquare,
    });
  });
  return result;
};

beforeEach(() => {
  options = undefined as unknown as ChessboardOptions;
});

describe("Board drag and drop", () => {
  it("lets you drag only your own pieces, and only when interactive", () => {
    const { rerender } = render(<Board fen={START} orientation="white" interactive onMove={vi.fn()} />);
    expect(drag("e2")).toBe(true);
    expect(drag("e7")).toBe(false); // Black's pawn on White's turn
    expect(drag("e4")).toBe(false); // empty square
    expect(drag(null)).toBe(false); // off the board
    rerender(<Board fen={START} orientation="white" interactive={false} onMove={vi.fn()} />);
    expect(drag("e2")).toBe(false);
  });

  it("shows the dragged piece's targets, then plays a legal drop", async () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START} orientation="white" interactive onMove={onMove} />);
    act(() => options.onPieceDrag!({ isSparePiece: false, piece, square: "e2" }));
    expect(options.squareStyles?.e4).toBeDefined(); // dot on a legal target
    expect(drop("e2", "e4")).toBe(true);
    expect(onMove).toHaveBeenCalledWith("e2", "e4");
  });

  it("snaps back illegal, empty and same-square drops without calling onMove", () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START} orientation="white" interactive onMove={onMove} />);
    expect(drop("e2", "e5")).toBe(false);
    expect(drop("e2", null)).toBe(false);
    expect(drop("e2", "e2")).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("opens the picker in Black's colours for a dropped promotion", async () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={BLACK_PROMO} orientation="black" interactive onMove={onMove} />);
    expect(drop("a2", "a1")).toBe(false); // waits for the picker
    expect(screen.getByRole("dialog", { name: "Promote pawn to" })).toBeInTheDocument();
    await userEvent.keyboard("{Enter}"); // focus starts on Queen
    expect(onMove).toHaveBeenCalledWith("a2", "a1", "q");
  });

  it("keeps the picker open for keys other than Escape", async () => {
    render(<Board fen={BLACK_PROMO} orientation="black" interactive onMove={vi.fn()} />);
    drop("a2", "a1");
    await userEvent.keyboard("x");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("ignores a drop on an unreadable position", () => {
    const onMove = vi.fn(() => true);
    render(<Board fen="not a fen" orientation="white" interactive onMove={onMove} />);
    expect(drop("e2", "e4")).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("only asks 'what if' for a legal target of the selected piece", () => {
    const onWhatIf = vi.fn();
    const { rerender } = render(<Board fen={START} orientation="white" interactive onMove={vi.fn()} onWhatIf={onWhatIf} />);
    act(() => options.onSquareClick!({ piece: null, square: "g1" }));
    act(() => options.onSquareRightClick!({ piece: null, square: "g4" })); // not a knight move
    expect(onWhatIf).not.toHaveBeenCalled();
    act(() => options.onSquareRightClick!({ piece: null, square: "f3" }));
    expect(onWhatIf).toHaveBeenCalledWith("g1", "f3");
    rerender(<Board fen={START} orientation="white" interactive onMove={vi.fn()} />);
    act(() => options.onSquareRightClick!({ piece: null, square: "f3" })); // no handler: nothing to do
  });
});
