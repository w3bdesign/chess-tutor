import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import { makeState } from "../test/fixtures";
import { useGameStore } from "./useGameStore";

afterEach(() => vi.unstubAllGlobals());

describe("useGameStore.run", () => {
  it("stores the state an action returns", async () => {
    const next = makeState({ totalPly: 1 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(next), { headers: { "content-type": "application/json" } })),
    );
    expect(await useGameStore.getState().run(() => api.move("e2", "e4"))).toBe(true);
    expect(useGameStore.getState().game?.totalPly).toBe(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("/api/move");
    expect(JSON.parse(String(init?.body))).toEqual({ from: "e2", to: "e4" });
  });

  it("shows the server's error detail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ detail: "That move is not possible right now." }), { status: 409 })),
    );
    expect(await useGameStore.getState().run(() => api.move("e2", "e5"))).toBe(false);
    expect(useGameStore.getState().error).toBe("That move is not possible right now.");
  });

  it("toggles and persists preferences", () => {
    useGameStore.getState().togglePref("hint");
    expect(useGameStore.getState().hint).toBe(true);
    expect(JSON.parse(localStorage.getItem("chess-tutor-v3:prefs")!).hint).toBe(true);
  });
});

describe("useGameStore.run edge cases", () => {
  it("keeps the current state when an action returns nothing", async () => {
    const game = makeState({ totalPly: 3 });
    useGameStore.setState({ game, error: "old" });
    expect(await useGameStore.getState().run(async () => undefined)).toBe(true);
    expect(useGameStore.getState().game).toBe(game);
    expect(useGameStore.getState().error).toBe("old");
  });

  it("shows something readable when an action throws a non-Error", async () => {
    expect(await useGameStore.getState().run(() => Promise.reject("socket closed"))).toBe(false);
    expect(useGameStore.getState().error).toBe("socket closed");
  });
});

describe("saved preferences", () => {
  const freshStore = async () => {
    vi.resetModules();
    return (await import("./useGameStore")).useGameStore;
  };
  afterEach(() => localStorage.clear());

  it("restores preferences saved in an earlier visit", async () => {
    localStorage.setItem("chess-tutor-v3:prefs", JSON.stringify({ tab: "engine", flipped: true }));
    const store = await freshStore();
    expect(store.getState()).toMatchObject({ tab: "engine", flipped: true, hint: false });
  });

  it("falls back to defaults when the saved preferences are corrupt", async () => {
    localStorage.setItem("chess-tutor-v3:prefs", "{not json");
    const store = await freshStore();
    expect(store.getState()).toMatchObject({ tab: "review", details: false, flipped: false });
  });
});
