import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { makeState } from "../test/fixtures";
import CapturedPieces from "./CapturedPieces";
import EvalBar from "./EvalBar";
import Navbar from "./Navbar";
import StatusCard from "./StatusCard";

describe("Navbar", () => {
  it("marks the current route", () => {
    render(
      <MemoryRouter initialEntries={["/puzzles"]}>
        <Navbar />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Puzzles" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Analysis" })).not.toHaveAttribute("aria-current");
  });
});

describe("StatusCard", () => {
  it("shows the connection state before the status", () => {
    const { rerender } = render(<StatusCard game={null} connection="connecting" />);
    expect(screen.getByText("Connecting to the tutor…")).toBeInTheDocument();
    rerender(<StatusCard game={makeState({ status: "Tutor is thinking..." })} connection="open" />);
    expect(screen.getByText("Tutor is thinking...")).toBeInTheDocument();
  });
});

describe("CapturedPieces", () => {
  it("renders nothing at the start and the material lead later", () => {
    const { container, rerender } = render(<CapturedPieces fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CapturedPieces fen="r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" />);
    expect(screen.getByText("White took")).toBeInTheDocument();
    expect(screen.getByText("♞")).toBeInTheDocument();
    expect(screen.getByText("+3")).toBeInTheDocument();
  });
});

describe("EvalBar", () => {
  it("fills from Black's side when the board is flipped and labels mate", () => {
    render(<EvalBar cp={null} mate={-2} orientation="black" />);
    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuenow", "0");
    expect(meter).toHaveAttribute("aria-valuetext", "M2");
  });
});
