import type { ArrowJSON, GameState } from "../api/types";

export type Tab = "review" | "position" | "engine" | "chat";

export interface OverlayPrefs {
  tab: Tab;
  details: boolean;
  hint: boolean;
}

export interface Overlays {
  arrows: ArrowJSON[];
  marks: string[];
}

/**
 * What to draw on the board for the active tab. A port of v2's
 * ``ChessTutorApp._overlays``: only the essentials by default, details add
 * attack arrows and fact squares, and the engine's move hides behind the hint.
 */
export function overlaysFor(state: GameState, prefs: OverlayPrefs): Overlays {
  const arrows: ArrowJSON[] = [];
  const marks: string[] = [];

  if (prefs.tab === "review") {
    if (state.review) {
      const keep = prefs.details ? ["best", "reply", "attack"] : ["best", "reply"];
      arrows.push(...state.review.arrows.filter((a) => keep.includes(a.kind)));
      if (prefs.details) marks.push(...state.review.marks);
    }
    if (state.coaching && state.isHumanTurn) {
      arrows.push(...state.coaching.arrows.filter((a) => a.kind !== "best" || prefs.hint));
    }
  } else if (prefs.tab === "position") {
    for (const fact of state.facts.slice(0, prefs.details ? 12 : 5)) {
      marks.push(...fact.squares.slice(0, 3));
    }
  } else if (prefs.tab === "engine") {
    const best = state.rows[0];
    if (best && best.uci.length >= 4) {
      arrows.push({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), kind: "best" });
    }
  } else {
    marks.push(...state.chatMarks);
  }

  return { arrows, marks: [...new Set(marks)] };
}
