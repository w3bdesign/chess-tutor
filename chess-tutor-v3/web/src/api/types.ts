// Mirror of server/chess_tutor_api/schemas.py. Keep the two in step.

export type ColorName = "white" | "black";
export type ArrowKind = "played" | "best" | "reply" | "attack";

export interface ArrowJSON {
  from: string;
  to: string;
  kind: ArrowKind;
}

export interface Review {
  ply: number;
  color: ColorName;
  side: string;
  uci: string;
  san: string;
  number: string;
  label: string;
  title: string;
  evalText: string;
  points: string[];
  problem: string;
  better: string;
  arrows: ArrowJSON[];
  marks: string[];
  terms: string[];
  winDrop: number | null;
}

export interface Coaching {
  evalText: string;
  warnings: string[];
  bestText: string;
  plans: string[];
  arrows: ArrowJSON[];
  marks: string[];
  terms: string[];
}

export interface Fact {
  category: string;
  text: string;
  goodFor: ColorName | null;
  squares: string[];
  terms: string[];
}

export interface Plan {
  text: string;
  squares: string[];
}

export interface EngineRow {
  rank: number;
  move: string;
  uci: string;
  score: string;
  lossCp: number;
  isBest: boolean;
  isChosen: boolean;
  pv: string;
  pvSan: string;
  comment: string;
}

export interface MoveEntry {
  ply: number;
  san: string;
  uci: string;
  piece: string;
  color: ColorName;
  label: string;
}

export interface SideSummary {
  side: string;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
}

export interface GameSummary {
  reviewed: number;
  total: number;
  white: SideSummary;
  black: SideSummary;
  turningPoints: Review[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface GameState {
  fen: string;
  turn: ColorName;
  lastMove: string | null;
  viewPly: number;
  totalPly: number;
  atLatest: boolean;
  checkSquare: string | null;
  humanColor: ColorName;
  opponent: string;
  analysisMode: boolean;
  headers: Record<string, string>;
  isHumanTurn: boolean;
  canPlayFromHere: boolean;
  gameOver: boolean;
  status: string;
  thinking: boolean;
  headline: string;
  narrative: string;
  clocks: { you: string; opponent: string } | null;
  eval: { cp: number | null; mate: number | null; words: string };
  review: Review | null;
  previousReview: Review | null;
  coaching: Coaching | null;
  facts: Fact[];
  plans: Record<ColorName, Plan[]>;
  rows: EngineRow[];
  moves: MoveEntry[];
  summary: GameSummary | null;
  chatEnabled: boolean;
  chat: ChatMessage[];
  chatMarks: string[];
  chatBusy: boolean;
}

export interface Puzzle {
  id: string;
  fen: string;
  solution: string[];
  rating: number | null;
  themes: string[];
  /** The opponent's move that led to ``fen`` (UCI), if Lichess sent one. */
  lastMove: string | null;
  url: string;
}

/** Lichess puzzle filters, mirroring ``Theme`` / ``Difficulty`` in ``puzzles.py``. */
export type PuzzleTheme =
  | "mix"
  | "opening"
  | "middlegame"
  | "endgame"
  | "mateIn1"
  | "mateIn2"
  | "mateIn3"
  | "fork"
  | "pin"
  | "skewer"
  | "discoveredAttack"
  | "hangingPiece"
  | "sacrifice"
  | "backRankMate"
  | "promotion"
  | "defensiveMove"
  | "rookEndgame";
export type PuzzleDifficulty = "easiest" | "easier" | "normal" | "harder" | "hardest";

export type Promotion = "q" | "r" | "b" | "n";
