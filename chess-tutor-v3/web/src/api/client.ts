import type { GameState, Promotion, Puzzle, PuzzleDifficulty, PuzzleTheme, Review } from "./types";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("application/json") ? res.json() : res.text()) as Promise<T>;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export const api = {
  move: (from: string, to: string, promotion?: Promotion) =>
    post<GameState>("/api/move", { from, to, promotion }),
  whatIf: (from: string, to: string) => post<GameState>("/api/whatif", { from, to }),
  view: (target: { ply: number } | { delta: number }) => post<GameState>("/api/view", target),
  playFromHere: () => post<GameState>("/api/play-from-here"),
  newGame: (color: "white" | "black" = "white") => post<GameState>("/api/new", { color }),
  importPgn: (text: string) =>
    request<GameState>("/api/pgn/import", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: text,
    }),
  exportPgn: () => request<string>("/api/pgn/export"),
  chat: (question: string) => post<GameState>("/api/chat", { question }),
  glossary: () => request<Record<string, string>>("/api/glossary"),
  review: (fen: string, uci: string) => post<Review>("/api/review", { fen, uci }),
  puzzle: (angle: PuzzleTheme = "mix", difficulty: PuzzleDifficulty = "normal") =>
    request<Puzzle>(`/api/puzzle?${new URLSearchParams({ angle, difficulty }).toString()}`),
};

export function stateSocketUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/ws`;
}
