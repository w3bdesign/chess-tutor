import type { Tab } from "./overlays";

export const TABS: { id: Tab; label: string; key: string }[] = [
  { id: "review", label: "Review", key: "1" },
  { id: "position", label: "Position", key: "2" },
  { id: "engine", label: "Engine", key: "3" },
  { id: "chat", label: "Chat", key: "C" },
];

export const CHAT_INPUT_ID = "coach-chat-input";
