import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { useGameStore } from "./stores/useGameStore";

class SilentSocket {
  onopen = null;
  onmessage = null;
  onclose = null;
  close() {}
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", SilentSocket);
  window.history.pushState({}, "", "/");
});
afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
  it("renders the shell, connects, and shows dismissible errors", async () => {
    render(<App />);
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(useGameStore.getState().connection).toBe("connecting");
    act(() => useGameStore.setState({ error: "That move is not possible right now." }));
    expect(screen.getByRole("alert")).toHaveTextContent("That move is not possible right now.");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
