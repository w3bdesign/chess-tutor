import { describe, expect, it } from "vitest";

import { makeReview, makeState } from "../test/fixtures";
import { capturedFromFen } from "./captured";
import { shortScore, whiteShare } from "./evaluation";
import { labelTone, pointTone, sanWithSymbol } from "./labels";
import { overlaysFor } from "./overlays";
import { formatMove, pieceGlyph } from "./pieces";
import { replay } from "./replay";
import { cleanAi } from "./text";

describe("pieces", () => {
  it("formats moves like v1's move list", () => {
    expect(pieceGlyph("N", "white")).toBe("♘");
    expect(formatMove("n", "Nf6", "black")).toBe("♞Nf6");
  });
});

describe("capturedFromFen", () => {
  it("is empty at the start", () => {
    const c = capturedFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    expect(c).toEqual({ byWhite: [], byBlack: [], balance: 0 });
  });

  it("lists captures most valuable first and the material balance", () => {
    // White is missing a pawn; Black is missing a knight and a pawn.
    const c = capturedFromFen("r1bqkbnr/ppp1pppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1");
    expect(c.byWhite).toEqual(["n", "p"]);
    expect(c.byBlack).toEqual(["p"]);
    expect(c.balance).toBe(3);
  });
});

describe("evaluation", () => {
  it("maps scores onto White's share of the bar", () => {
    expect(whiteShare(0, null)).toBeCloseTo(0.5);
    expect(whiteShare(300, null)).toBeGreaterThan(0.7);
    expect(whiteShare(-300, null)).toBeLessThan(0.3);
    expect(whiteShare(null, 3)).toBe(1);
    expect(whiteShare(null, -2)).toBe(0);
    expect(whiteShare(null, null)).toBe(0.5);
  });

  it("formats short scores", () => {
    expect(shortScore(135, null)).toBe("+1.4");
    expect(shortScore(-40, null)).toBe("-0.4");
    expect(shortScore(null, -3)).toBe("M3");
    expect(shortScore(null, null)).toBe("");
  });
});

describe("labelTone", () => {
  it("groups v2 labels", () => {
    expect(labelTone("Best")).toBe("good");
    expect(labelTone("Inaccuracy")).toBe("warn");
    expect(labelTone("Mistake")).toBe("mistake");
    expect(labelTone("Blunder")).toBe("bad");
    expect(labelTone("")).toBe("neutral");
  });

  it("adds the label symbol without doubling a mate sign", () => {
    expect(sanWithSymbol("Qh5", "Blunder")).toBe("Qh5??");
    expect(sanWithSymbol("Nf3#", "Checkmate")).toBe("Nf3#");
    expect(sanWithSymbol("Nf3", "Good")).toBe("Nf3");
  });

  it("reads v2's +/- imbalance-change points", () => {
    expect(pointTone("+ Now: White has the bishop pair.")).toEqual({ text: "White has the bishop pair.", tone: "good" });
    expect(pointTone("- Now: Black's king is in the centre.").tone).toBe("bad");
    expect(pointTone("Develops the knight.")).toEqual({ text: "Develops the knight.", tone: null });
  });
});

describe("cleanAi (port of v2 clean_ai)", () => {
  it("drops citations and markdown, keeps bullets", () => {
    expect(cleanAi("**Plan:** push the pawn [F4, F7].\n- Trade rooks [E1]")).toBe(
      "Plan: push the pawn.\n· Trade rooks",
    );
  });
});

describe("overlaysFor (port of v2 _overlays)", () => {
  const review = makeReview();

  it("shows best and reply arrows on the Review tab, attacks only with details", () => {
    const state = makeState({ review });
    const basic = overlaysFor(state, { tab: "review", details: false, hint: false });
    expect(basic.arrows.map((a) => a.kind)).toEqual(["best", "reply"]);
    expect(basic.marks).toEqual([]);
    const full = overlaysFor(state, { tab: "review", details: true, hint: false });
    expect(full.arrows.map((a) => a.kind)).toEqual(["best", "reply", "attack"]);
    expect(full.marks).toEqual(["e4", "d5"]);
  });

  it("hides the coaching best move until the hint is on", () => {
    const state = makeState({
      coaching: {
        evalText: "",
        warnings: [],
        bestText: "Nf3 develops.",
        plans: [],
        arrows: [
          { from: "g1", to: "f3", kind: "best" },
          { from: "c7", to: "c5", kind: "reply" },
        ],
        marks: [],
        terms: [],
      },
    });
    expect(overlaysFor(state, { tab: "review", details: false, hint: false }).arrows).toHaveLength(1);
    expect(overlaysFor(state, { tab: "review", details: false, hint: true }).arrows).toHaveLength(2);
  });

  it("marks fact squares on the Position tab (3 per fact, deduplicated)", () => {
    const state = makeState({
      facts: [
        { category: "space", text: "a", goodFor: "white", squares: ["e4", "d4", "c4", "b4"], terms: [] },
        { category: "files", text: "b", goodFor: null, squares: ["e4", "e5"], terms: [] },
      ],
    });
    expect(overlaysFor(state, { tab: "position", details: false, hint: false }).marks).toEqual([
      "e4",
      "d4",
      "c4",
      "e5",
    ]);
  });

  it("draws the engine's top line on the Engine tab and chat marks on Chat", () => {
    const state = makeState({
      rows: [
        { rank: 1, move: "e4", uci: "e2e4", score: "+0.3", lossCp: 0, isBest: true, isChosen: false, pv: "", pvSan: "", comment: "" },
      ],
      chatMarks: ["f7"],
    });
    expect(overlaysFor(state, { tab: "engine", details: false, hint: false }).arrows).toEqual([
      { from: "e2", to: "e4", kind: "best" },
    ]);
    expect(overlaysFor(state, { tab: "chat", details: false, hint: false }).marks).toEqual(["f7"]);
  });
});

describe("replay", () => {
  it("replays UCI moves and aligns a Black-to-move start", () => {
    const fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const { entries, fen: after } = replay(fen, ["e7e5", "g1f3"]);
    expect(entries.map((e) => [e.ply, e.san, e.color])).toEqual([
      [1, "e5", "black"],
      [2, "Nf3", "white"],
    ]);
    expect(after.split(" ")[1]).toBe("b");
  });
});
