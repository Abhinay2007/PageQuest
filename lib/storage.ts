import type { PlayerState } from "./game";
import { rollDay } from "./game";

const KEY = "pagequest_v1";

export function loadState(): PlayerState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlayerState;
    if (!parsed || !parsed.player || typeof parsed.xp !== "number") return null;
    return rollDay(parsed);
  } catch {
    return null;
  }
}

export function saveState(s: PlayerState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full/blocked — app still works in-memory for the session
  }
}
