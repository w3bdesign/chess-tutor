import type { GameState, Review } from "../api/types";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    ply: 0,
    color: "white",
    side: "You",
    uci: "e2e4",
    san: "e4",
    number: "1.",
    label: "Best",
    title: "1. e4!  Best",
    evalText: "the position is equal (+0.2)",
    points: ["Takes the centre.", "Opens lines for the bishop and queen.", "Prepares castling."],
    problem: "",
    better: "",
    arrows: [
      { from: "e2", to: "e4", kind: "played" },
      { from: "d2", to: "d4", kind: "best" },
      { from: "e7", to: "e5", kind: "reply" },
      { from: "e4", to: "d5", kind: "attack" },
    ],
    marks: ["e4", "d5"],
    terms: ["outpost"],
    winDrop: 0,
    ...overrides,
  };
}

export function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    fen: START_FEN,
    turn: "white",
    lastMove: null,
    viewPly: 0,
    totalPly: 0,
    atLatest: true,
    checkSquare: null,
    humanColor: "white",
    opponent: "Tutor",
    analysisMode: false,
    headers: {},
    isHumanTurn: true,
    canPlayFromHere: false,
    gameOver: false,
    status: "Your move.",
    thinking: false,
    headline: "",
    narrative: "",
    clocks: null,
    eval: { cp: 20, mate: null, words: "the position is equal (+0.2)" },
    review: null,
    previousReview: null,
    coaching: null,
    facts: [],
    plans: { white: [], black: [] },
    rows: [],
    moves: [],
    summary: null,
    chatEnabled: false,
    chat: [],
    chatMarks: [],
    chatBusy: false,
    ...overrides,
  };
}
