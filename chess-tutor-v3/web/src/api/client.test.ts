import { afterEach, describe, expect, it, vi } from "vitest";

import { mockFetch } from "../test/fetch";
import { ApiError, api, stateSocketUrl } from "./client";

afterEach(() => vi.unstubAllGlobals());

const respond = (body: BodyInit | null, init: ResponseInit) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));

describe("api client", () => {
  it("calls each endpoint with the right method, path and body", async () => {
    const calls = mockFetch({
      "POST /api/review": { san: "e4" },
      "GET /api/puzzle?angle=mix&difficulty=normal": { id: "p1" },
      "GET /api/puzzle?angle=fork&difficulty=hardest": { id: "p2" },
      "GET /api/glossary": { outpost: "…" },
      "POST /api/view": {},
      "POST /api/new": {},
      "POST /api/chat": {},
      "POST /api/play-from-here": {},
      "GET /api/pgn/export": "1. e4 *",
    });
    expect(await api.review("fen", "e2e4")).toEqual({ san: "e4" });
    expect(await api.puzzle()).toEqual({ id: "p1" });
    expect(await api.puzzle("fork", "hardest")).toEqual({ id: "p2" });
    expect(await api.glossary()).toEqual({ outpost: "…" });
    await api.view({ delta: -1 });
    await api.newGame();
    await api.chat("Plan?");
    await api.playFromHere();
    expect(await api.exportPgn()).toBe("1. e4 *");
    expect(calls.map((c) => `${c.method} ${c.url} ${JSON.stringify(c.body) ?? ""}`)).toEqual([
      'POST /api/review {"fen":"fen","uci":"e2e4"}',
      "GET /api/puzzle?angle=mix&difficulty=normal ",
      "GET /api/puzzle?angle=fork&difficulty=hardest ",
      "GET /api/glossary ",
      'POST /api/view {"delta":-1}',
      'POST /api/new {"color":"white"}',
      'POST /api/chat {"question":"Plan?"}',
      "POST /api/play-from-here ",
      "GET /api/pgn/export ",
    ]);
  });

  it("uses the server's detail message for errors", async () => {
    respond(JSON.stringify({ detail: "Illegal move." }), { status: 422, statusText: "Unprocessable" });
    await expect(api.review("fen", "e2e5")).rejects.toMatchObject({ status: 422, message: "Illegal move." });
  });

  it("falls back to the status text for FastAPI validation errors (detail is a list)", async () => {
    respond(JSON.stringify({ detail: [{ loc: ["body", "uci"], msg: "bad" }] }), {
      status: 422,
      statusText: "Unprocessable Entity",
    });
    const err = await api.review("fen", "zz").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe("Unprocessable Entity");
  });

  it("falls back to the status text when the error body isn't JSON", async () => {
    respond("<html>Bad gateway</html>", { status: 502, statusText: "Bad Gateway" });
    await expect(api.puzzle()).rejects.toMatchObject({ status: 502, message: "Bad Gateway" });
  });

  it("reads text responses, and empty ones with no content type", async () => {
    respond("1. e4 *", { status: 200 });
    expect(await api.exportPgn()).toBe("1. e4 *");
    respond(null, { status: 200 });
    expect(await api.exportPgn()).toBe("");
  });

  it("uses wss on https pages", () => {
    expect(stateSocketUrl()).toMatch(/^ws:\/\//);
    vi.stubGlobal("location", { protocol: "https:", host: "tutor.example" });
    expect(stateSocketUrl()).toBe("wss://tutor.example/api/ws");
  });
});
