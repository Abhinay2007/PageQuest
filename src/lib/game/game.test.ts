import { describe, expect, it } from "vitest";
import {
  addDays,
  applyQualifyingDay,
  dayKeyAt,
  daysBetween,
  isValidDayKey,
  levelInfo,
  minutesXpAward,
  quizXpAward,
  weekEndInstant,
  weekKeyAt,
  weekKeyForDay,
  weekStartInstant,
  XP_RULES,
} from "./index";

describe("IST date helpers", () => {
  it("computes IST day keys across the UTC date boundary", () => {
    expect(dayKeyAt(new Date("2026-12-25T18:29:59Z"))).toBe("2026-12-25");
    expect(dayKeyAt(new Date("2026-12-25T18:30:00Z"))).toBe("2026-12-26");
  });

  it("handles day arithmetic and validation", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-20", "2026-12-25")).toBe(5);
    expect(isValidDayKey("2026-02-30")).toBe(false);
    expect(isValidDayKey("2026-12-25")).toBe(true);
  });

  it("uses Monday-based IST weeks", () => {
    expect(weekKeyForDay("2026-12-25")).toBe("2026-12-21"); // Friday -> Monday
    expect(weekKeyForDay("2026-12-21")).toBe("2026-12-21");
    expect(weekKeyForDay("2026-12-27")).toBe("2026-12-21"); // Sunday belongs to same week
    expect(weekKeyAt(new Date("2026-12-27T18:29:59Z"))).toBe("2026-12-21");
    expect(weekKeyAt(new Date("2026-12-27T18:30:00Z"))).toBe("2026-12-28"); // Monday IST
    expect(weekStartInstant("2026-12-21").toISOString()).toBe("2026-12-20T18:30:00.000Z");
    expect(weekEndInstant("2026-12-21").toISOString()).toBe("2026-12-27T18:30:00.000Z");
  });
});

describe("XP rules", () => {
  it("caps minute XP at 150 per day", () => {
    expect(minutesXpAward(5, 0)).toBe(50);
    expect(minutesXpAward(20, 0)).toBe(150);
    expect(minutesXpAward(5, 100)).toBe(50);
    expect(minutesXpAward(5, 140)).toBe(10);
    expect(minutesXpAward(5, 150)).toBe(0);
  });

  it("awards quiz XP once-per-score basis with perfect bonus", () => {
    expect(quizXpAward(0)).toBe(0);
    expect(quizXpAward(1)).toBe(30);
    expect(quizXpAward(2)).toBe(60);
    expect(quizXpAward(3)).toBe(140);
    expect(quizXpAward(99)).toBe(140);
  });

  it("computes levels from total XP", () => {
    expect(levelInfo(0).current.title).toBe("Bookworm");
    expect(levelInfo(99).current.title).toBe("Bookworm");
    expect(levelInfo(100).current.title).toBe("Page Explorer");
    expect(levelInfo(650).current.title).toBe("Story Sage");
    expect(levelInfo(1500).current.title).toBe("Legend");
    expect(levelInfo(1500).next).toBeNull();
    expect(levelInfo(50).progress).toBeCloseTo(0.5);
  });

  it("exposes the configured minute cap", () => {
    expect(XP_RULES.maxMinutesXpPerDay).toBe(150);
  });
});

describe("streak transitions", () => {
  const fresh = { streak: 0, longestStreak: 0, freezes: 1, lastReadDay: null };

  it("starts a streak on first qualifying day and is idempotent same day", () => {
    const first = applyQualifyingDay(fresh, "2026-12-25");
    expect(first).toMatchObject({ streak: 1, longestStreak: 1, lastReadDay: "2026-12-25", qualifiedToday: true });
    const again = applyQualifyingDay(first, "2026-12-25");
    expect(again.qualifiedToday).toBe(false);
    expect(again.streak).toBe(1);
  });

  it("extends on consecutive days", () => {
    const state = { streak: 2, longestStreak: 2, freezes: 1, lastReadDay: "2026-12-24" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 3, freezes: 1, freezeUsed: false, message: null });
  });

  it("auto-applies a freeze to bridge a one-day gap", () => {
    const state = { streak: 5, longestStreak: 5, freezes: 1, lastReadDay: "2026-12-23" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 6, freezes: 0, freezeUsed: true });
    expect(next.message).toContain("Freeze");
  });

  it("resets when a one-day gap has no freeze", () => {
    const state = { streak: 5, longestStreak: 5, freezes: 0, lastReadDay: "2026-12-23" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 1, longestStreak: 5, freezes: 0, freezeUsed: false });
  });

  it("resets after a longer gap", () => {
    const state = { streak: 5, longestStreak: 5, freezes: 3, lastReadDay: "2026-12-20" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 1, freezes: 3, freezeUsed: false });
  });

  it("earns a freeze every 7-day milestone once", () => {
    const state = { streak: 6, longestStreak: 6, freezes: 0, lastReadDay: "2026-12-24" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 7, freezes: 1, freezeEarned: true });
    expect(next.message).toContain("Freeze");
    const repeat = applyQualifyingDay(next, "2026-12-25");
    expect(repeat.freezes).toBe(1);
  });

  it("can both use a freeze and earn a new one on the same day", () => {
    const state = { streak: 6, longestStreak: 6, freezes: 1, lastReadDay: "2026-12-23" };
    const next = applyQualifyingDay(state, "2026-12-25");
    expect(next).toMatchObject({ streak: 7, freezes: 1, freezeUsed: true, freezeEarned: true });
  });
});
