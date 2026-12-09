import { describe, expect, it } from "vitest";

import { makeState } from "../test/fixtures";
import { capturedFromFen } from "./captured";
import { whiteShare } from "./evaluation";
import { overlaysFor } from "./overlays";
import { pieceGlyph } from "./pieces";
import { matchSolution } from "./replay";
import { capitalize } from "./text";

describe("helper edge cases", () => {
  it("has no glyph for an unknown piece letter", () => {
    expect(pieceGlyph("x", "white")).toBe("");
  });

  it("leaves an empty string alone when capitalizing", () => {
    expect(capitalize("")).toBe("");
    expect(capitalize("white wins")).toBe("White wins");
  });

  it("splits the bar evenly for a mate score of zero", () => {
    expect(whiteShare(null, 0)).toBe(0.5);
  });

  it("counts a promoted queen as extra material, not a negative capture", () => {
    // White has two queens (one promoted) and is missing the a-pawn.
    const c = capturedFromFen("rnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/RNBQKBNQ w - - 0 1");
    expect(c.byBlack).toEqual(["r", "p"]); // rook gone, pawn promoted
    expect(c.byWhite).toEqual([]);
    expect(c.balance).toBe(9 - 5 - 1);
  });

  it("marks up to 12 facts' squares with details on", () => {
    const facts = Array.from({ length: 14 }, (_, i) => ({
      category: "space",
      text: `fact ${i}`,
      goodFor: null,
      squares: [`a${(i % 8) + 1}`, `h${(i % 8) + 1}`],
      terms: [],
    }));
    const state = makeState({ facts });
    expect(overlaysFor(state, { tab: "position", details: false, hint: false }).marks).toHaveLength(10);
    expect(overlaysFor(state, { tab: "position", details: true, hint: false }).marks).toHaveLength(16);
  });
});

describe("matchSolution", () => {
  it("accepts the exact move and the same squares without a promotion piece", () => {
    expect(matchSolution("e2e4", "e2e4")).toBe("e2e4");
    expect(matchSolution("a7a8q", "a7a8q")).toBe("a7a8q");
    expect(matchSolution("a7a8", "a7a8q")).toBe("a7a8q"); // auto-queen counts
  });

  it("rejects other moves, a wrong promotion piece, and a finished puzzle", () => {
    expect(matchSolution("e2e3", "e2e4")).toBeNull();
    expect(matchSolution("a7a8n", "a7a8q")).toBeNull();
    expect(matchSolution("e2e4", undefined)).toBeNull();
  });
});
