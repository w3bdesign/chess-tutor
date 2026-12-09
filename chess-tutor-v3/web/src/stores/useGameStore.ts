import { create } from "zustand";

import { stateSocketUrl } from "../api/client";
import type { GameState } from "../api/types";
import type { Tab } from "../lib/overlays";

const PREFS_KEY = "chess-tutor-v3:prefs";

interface Prefs {
  tab: Tab;
  details: boolean;
  hint: boolean;
  glossary: boolean;
  flipped: boolean;
}

const DEFAULT_PREFS: Prefs = {
  tab: "review",
  details: false,
  hint: false,
  glossary: false,
  flipped: false,
};

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: prefs just won't persist */
  }
}

export type Connection = "connecting" | "open" | "closed";

interface GameStore extends Prefs {
  game: GameState | null;
  connection: Connection;
  error: string | null;

  setGame: (game: GameState) => void;
  setConnection: (c: Connection) => void;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  togglePref: (key: "details" | "hint" | "glossary" | "flipped") => void;
  clearError: () => void;
  /** Run an API action; its returned state replaces ours, errors show in the banner. */
  run: (action: () => Promise<GameState | void>) => Promise<boolean>;
}

export const useGameStore = create<GameStore>((set, get) => ({
  ...loadPrefs(),
  game: null,
  connection: "connecting",
  error: null,

  setGame: (game) => set({ game }),
  setConnection: (connection) => set({ connection }),
  setPref: (key, value) => {
    set({ [key]: value } as Pick<Prefs, typeof key>);
    const { tab, details, hint, glossary, flipped } = get();
    savePrefs({ tab, details, hint, glossary, flipped });
  },
  togglePref: (key) => get().setPref(key, !get()[key]),
  clearError: () => set({ error: null }),
  run: async (action) => {
    try {
      const result = await action();
      if (result) set({ game: result, error: null });
      return true;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },
}));

/** Keep the store fed from /api/ws, reconnecting with backoff. Returns a disposer. */
export function connectStateSocket(): () => void {
  let socket: WebSocket | null = null;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const { setGame, setConnection } = useGameStore.getState();

  const open = () => {
    setConnection("connecting");
    socket = new WebSocket(stateSocketUrl());
    socket.onopen = () => {
      retry = 0;
      setConnection("open");
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      setGame(JSON.parse(event.data) as GameState);
    };
    socket.onclose = () => {
      if (disposed) return;
      setConnection("closed");
      timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
    };
  };

  open();
  return () => {
    disposed = true;
    clearTimeout(timer);
    socket?.close();
  };
}
