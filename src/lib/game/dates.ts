import { GAME_TIMEZONE } from "./rules";

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: GAME_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar day key (YYYY-MM-DD) in IST for a given instant (defaults to now). */
export function dayKeyAt(date: Date = new Date()): string {
  const parts = partsFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) throw new Error("Could not compute IST day key");
  return `${year}-${month}-${day}`;
}

export function isValidDayKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const parsed = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key;
}

export function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from dayA to dayB (positive when dayB is later). */
export function daysBetween(dayA: string, dayB: string): number {
  const a = Date.parse(`${dayA}T00:00:00Z`);
  const b = Date.parse(`${dayB}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** Monday-based week key (YYYY-MM-DD of that week's Monday) for a day key. */
export function weekKeyForDay(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  const dayOfWeek = date.getUTCDay(); // 0 Sun … 6 Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return addDays(dayKey, -daysSinceMonday);
}

export function weekKeyAt(date: Date = new Date()): string {
  return weekKeyForDay(dayKeyAt(date));
}

/** Start instant (00:00 IST) of a day key. */
export function dayStartInstant(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00+05:30`);
}

/** End instant (next day 00:00 IST) of a day key. */
export function dayEndInstant(dayKey: string): Date {
  return new Date(dayStartInstant(dayKey).getTime() + 86_400_000);
}

/** Start instant (Monday 00:00 IST) of a week key. */
export function weekStartInstant(weekKey: string): Date {
  return new Date(`${weekKey}T00:00:00+05:30`);
}

/** End instant (next Monday 00:00 IST) of a week key — when the league resets. */
export function weekEndInstant(weekKey: string): Date {
  return new Date(`${addDays(weekKey, 7)}T00:00:00+05:30`);
}
