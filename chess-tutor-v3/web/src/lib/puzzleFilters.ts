import type { PuzzleDifficulty, PuzzleTheme } from "../api/types";

export const PUZZLE_THEMES: readonly { value: PuzzleTheme; label: string }[] = [
  { value: "mix", label: "Any theme" },
  { value: "opening", label: "Opening" },
  { value: "middlegame", label: "Middlegame" },
  { value: "endgame", label: "Endgame" },
  { value: "mateIn1", label: "Mate in 1" },
  { value: "mateIn2", label: "Mate in 2" },
  { value: "mateIn3", label: "Mate in 3" },
  { value: "fork", label: "Fork" },
  { value: "pin", label: "Pin" },
  { value: "skewer", label: "Skewer" },
  { value: "discoveredAttack", label: "Discovered attack" },
  { value: "hangingPiece", label: "Hanging piece" },
  { value: "sacrifice", label: "Sacrifice" },
  { value: "backRankMate", label: "Back-rank mate" },
  { value: "promotion", label: "Promotion" },
  { value: "defensiveMove", label: "Defensive move" },
  { value: "rookEndgame", label: "Rook endgame" },
];

export const PUZZLE_DIFFICULTIES: readonly { value: PuzzleDifficulty; label: string }[] = [
  { value: "easiest", label: "Easiest" },
  { value: "easier", label: "Easier" },
  { value: "normal", label: "Normal" },
  { value: "harder", label: "Harder" },
  { value: "hardest", label: "Hardest" },
];

export interface PuzzleFilters {
  angle: PuzzleTheme;
  difficulty: PuzzleDifficulty;
}

export const DEFAULT_FILTERS: PuzzleFilters = { angle: "mix", difficulty: "normal" };
const STORAGE_KEY = "chess-tutor:puzzle-filters";

/** "mateIn2" → "Mate in 2", "advancedPawn" → "Advanced pawn": Lichess theme keys made readable. */
export function themeLabel(theme: string): string {
  const known = PUZZLE_THEMES.find((t) => t.value === theme);
  if (known) return known.label;
  const words = theme.replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The viewer's last choice; storage can be missing or blocked, so fall back to the defaults. */
export function loadFilters(): PuzzleFilters {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<PuzzleFilters> | null;
    return {
      angle: PUZZLE_THEMES.some((t) => t.value === raw?.angle) ? raw!.angle! : DEFAULT_FILTERS.angle,
      difficulty: PUZZLE_DIFFICULTIES.some((d) => d.value === raw?.difficulty)
        ? raw!.difficulty!
        : DEFAULT_FILTERS.difficulty,
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function saveFilters(filters: PuzzleFilters): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    /* storage blocked: the choice just isn't remembered */
  }
}
