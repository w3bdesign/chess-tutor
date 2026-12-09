/** Tone for a v2 move-quality label (drives colour tokens in index.css). */
export type Tone = "good" | "warn" | "mistake" | "bad" | "neutral";

export function labelTone(label: string): Tone {
  switch (label) {
    case "Best":
    case "Excellent":
    case "Good":
    case "Checkmate":
      return "good";
    case "Inaccuracy":
      return "warn";
    case "Mistake":
      return "mistake";
    case "Blunder":
      return "bad";
    default:
      return "neutral";
  }
}

export const TONE_TEXT: Record<Tone, string> = {
  good: "text-good",
  warn: "text-warn",
  mistake: "text-mistake",
  bad: "text-bad",
  neutral: "text-slate-600",
};

export const TONE_PILL: Record<Tone, string> = {
  good: "bg-green-50 text-good ring-green-200",
  warn: "bg-amber-50 text-warn ring-amber-200",
  mistake: "bg-orange-50 text-mistake ring-orange-200",
  bad: "bg-red-50 text-bad ring-red-200",
  neutral: "bg-slate-50 text-slate-600 ring-slate-200",
};

export const LABEL_SYMBOL: Record<string, string> = {
  Best: "!",
  Inaccuracy: "?!",
  Mistake: "?",
  Blunder: "??",
  Checkmate: "#",
};

/** SAN plus the label's symbol ("e4!", "Qh5??"), without doubling a mate sign. */
export function sanWithSymbol(san: string, label: string): string {
  const sym = LABEL_SYMBOL[label] ?? "";
  return sym && san.endsWith(sym) ? san : `${san}${sym}`;
}

/**
 * Port of v2's ``PanelMixin._bullet``: "+ Now: …" / "- Now: …" points are
 * imbalance changes, good (+) or bad (-) for the side that moved.
 */
export function pointTone(point: string): { text: string; tone: "good" | "bad" | null } {
  if (point.startsWith("+ ")) return { text: point.slice(2).replace("Now: ", ""), tone: "good" };
  if (point.startsWith("- ")) return { text: point.slice(2).replace("Now: ", ""), tone: "bad" };
  return { text: point, tone: null };
}
