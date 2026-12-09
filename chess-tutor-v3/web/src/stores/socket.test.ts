import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeState } from "../test/fixtures";
import { connectStateSocket, useGameStore } from "./useGameStore";

class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent<string>) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  useGameStore.setState({ game: null, connection: "connecting" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connectStateSocket", () => {
  it("feeds pushed states into the store and reconnects with backoff", () => {
    const dispose = connectStateSocket();
    const first = FakeSocket.instances[0]!;
    expect(first.url).toBe(`ws://${window.location.host}/api/ws`);

    first.onopen?.();
    expect(useGameStore.getState().connection).toBe("open");
    first.onmessage?.(new MessageEvent("message", { data: JSON.stringify(makeState({ totalPly: 3 })) }));
    expect(useGameStore.getState().game?.totalPly).toBe(3);

    first.onclose?.();
    expect(useGameStore.getState().connection).toBe("closed");
    vi.advanceTimersByTime(499);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(2);
    expect(useGameStore.getState().connection).toBe("connecting");

    FakeSocket.instances[1]!.onclose?.(); // second failure waits twice as long
    vi.advanceTimersByTime(999);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(3);

    dispose();
    expect(FakeSocket.instances[2]!.closed).toBe(true);
    FakeSocket.instances[2]!.onclose?.(); // no reconnect after dispose
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.instances).toHaveLength(3);
  });
});
