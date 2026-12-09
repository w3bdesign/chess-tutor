import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_FILTERS, loadFilters, saveFilters, themeLabel } from "./puzzleFilters";

const KEY = "chess-tutor:puzzle-filters";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("themeLabel", () => {
  it("uses the picker's label for known themes and splits other Lichess keys", () => {
    expect(themeLabel("backRankMate")).toBe("Back-rank mate");
    expect(themeLabel("mateIn4")).toBe("Mate in 4");
    expect(themeLabel("advancedPawn")).toBe("Advanced pawn");
    expect(themeLabel("short")).toBe("Short");
  });
});

describe("stored filters", () => {
  it("round-trips a saved choice", () => {
    saveFilters({ angle: "pin", difficulty: "harder" });
    expect(loadFilters()).toEqual({ angle: "pin", difficulty: "harder" });
  });

  it("falls back to the defaults for missing, unknown or broken values", () => {
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
    localStorage.setItem(KEY, JSON.stringify({ angle: "notATheme", difficulty: "hardest" }));
    expect(loadFilters()).toEqual({ angle: "mix", difficulty: "hardest" });
    localStorage.setItem(KEY, JSON.stringify({ angle: "fork", difficulty: 3 }));
    expect(loadFilters()).toEqual({ angle: "fork", difficulty: "normal" });
    localStorage.setItem(KEY, "{not json");
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
  });

  it("works when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
    expect(() => saveFilters({ angle: "pin", difficulty: "easiest" })).not.toThrow();
  });
});
