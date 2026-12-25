import { daysBetween, isValidDayKey } from "./dates";
import { STREAK_RULES } from "./rules";

export interface StreakState {
  streak: number;
  longestStreak: number;
  freezes: number;
  lastReadDay: string | null;
}

export interface StreakTransition extends StreakState {
  /** True when this qualifying action made the day count for the streak. */
  qualifiedToday: boolean;
  freezeUsed: boolean;
  freezeEarned: boolean;
  message: string | null;
}

/**
 * Pure streak rule (server is authoritative):
 * - First qualifying day starts a 1-day streak.
 * - Qualifying on the next day extends it.
 * - A one-day gap is bridged by consuming one freeze (auto-applied, with a message).
 * - Any bigger gap (or a one-day gap without a freeze) resets the streak to 1.
 * - Every 7-day milestone earns one freeze.
 * - Repeated calls on the same day are no-ops.
 */
export function applyQualifyingDay(state: StreakState, dayKey: string): StreakTransition {
  if (!isValidDayKey(dayKey)) throw new Error(`Invalid day key: ${dayKey}`);

  if (state.lastReadDay === dayKey) {
    return { ...state, qualifiedToday: false, freezeUsed: false, freezeEarned: false, message: null };
  }

  let streak: number;
  let freezes = state.freezes;
  let freezeUsed = false;
  let message: string | null = null;

  if (!state.lastReadDay) {
    streak = 1;
  } else {
    const gap = daysBetween(state.lastReadDay, dayKey);
    if (gap <= 0) {
      // Clock/date anomaly or earlier day — do not alter progress.
      return { ...state, qualifiedToday: false, freezeUsed: false, freezeEarned: false, message: null };
    }
    if (gap === 1) {
      streak = state.streak + 1;
    } else if (gap === 2 && freezes > 0) {
      freezes -= 1;
      streak = state.streak + 1;
      freezeUsed = true;
      message = "Streak Freeze used — your flame survives! 🔥";
    } else {
      streak = 1;
    }
  }

  let freezeEarned = false;
  if (streak > 0 && streak % STREAK_RULES.freezeEveryDays === 0) {
    freezes += 1;
    freezeEarned = true;
    const earnedMessage = `7-day milestone! +1 Streak Freeze earned ❄️`;
    message = message ? `${message} ${earnedMessage}` : earnedMessage;
  }

  return {
    streak,
    longestStreak: Math.max(state.longestStreak, streak),
    freezes,
    lastReadDay: dayKey,
    qualifiedToday: true,
    freezeUsed,
    freezeEarned,
    message,
  };
}

export function secondsQualifyForStreak(activeSeconds: number): boolean {
  return activeSeconds >= STREAK_RULES.minSessionSeconds;
}
