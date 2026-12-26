import { describe, expect, it } from "vitest";
import type { ChallengePayload } from "@/features/duels/server/service";
import type { ProfilePayload } from "@/features/profile/server/service";
import { buildChallengeCardModel, buildProfileCardModel } from "./model";

function challenge(overrides: Partial<ChallengePayload> = {}): ChallengePayload {
  return {
    code: "ABC234",
    status: "open",
    viewerRole: "guest",
    canPlay: false,
    outcome: null,
    expiresAt: "2027-01-02T00:00:00.000Z",
    createdAt: "2026-12-26T00:00:00.000Z",
    creator: { displayName: "आरव", avatar: "fox", score: 2 },
    invitee: null,
    passage: {
      id: "panch-01",
      title: "कबूतर और शिकारी",
      lang: "hi",
      paragraphs: ["..."],
      estMinutes: 3,
    },
    questions: null,
    ...overrides,
  };
}

function profile(overrides: Partial<ProfilePayload> = {}): ProfilePayload {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    displayName: "Aarav",
    avatar: "fox",
    streak: 4,
    longestStreak: 6,
    freezes: 1,
    lastReadDay: "2026-12-26",
    createdAt: "2026-12-25T00:00:00.000Z",
    totalXp: 320,
    weeklyXp: 180,
    level: {
      level: 3,
      title: "Chapter Hunter",
      emoji: "⚔️",
      minXp: 300,
      progress: 0.07,
      next: { level: 4, title: "Story Sage", minXp: 600 },
    },
    today: {
      dayKey: "2026-12-26",
      weekKey: "2026-12-21",
      xp: 80,
      minutesXp: 40,
      minutesXpCap: 150,
      minutesXpRemaining: 110,
      finishXp: 20,
      quizXp: 20,
      questXp: 0,
    },
    ...overrides,
  };
}

describe("share card models", () => {
  it("builds an open challenge model without a fake invitee score", () => {
    const model = buildChallengeCardModel(challenge());
    expect(model.title).toBe("कबूतर और शिकारी");
    expect(model.left).toEqual({ label: "Challenge bheja", name: "आरव", score: "2/3" });
    expect(model.right).toEqual({ label: "Tumhari baari", name: "Abhi khelo", score: "?" });
    expect(model.badge).toBe("Challenge open hai");
    expect(model.footer).toBe("Challenge code ABC234");
  });

  it("names the real winner for a completed duel", () => {
    const model = buildChallengeCardModel(
      challenge({
        status: "completed",
        invitee: { displayName: "Neha", avatar: "owl", score: 3 },
      })
    );
    expect(model.badge).toBe("Neha jeeta!");
    expect(model.left.score).toBe("2/3");
    expect(model.right).toEqual({ label: "Challenge liya", name: "Neha", score: "3/3" });
  });

  it("shows a draw when both scores match", () => {
    const model = buildChallengeCardModel(
      challenge({
        status: "completed",
        invitee: { displayName: "Neha", avatar: "owl", score: 2 },
      })
    );
    expect(model.badge).toBe("Barabar!");
  });

  it("marks an expired challenge honestly", () => {
    const model = buildChallengeCardModel(challenge({ status: "expired" }));
    expect(model.badge).toBe("Expire ho gaya");
    expect(model.right.score).toBe("—");
  });

  it("uses real profile stats and handles Indic initials", () => {
    const model = buildProfileCardModel(profile());
    expect(model.avatarInitial).toBe("A");
    expect(model.levelLabel).toBe("Level 3");
    expect(model.levelTitle).toBe("Chapter Hunter");
    expect(model.stats).toEqual([
      { label: "Total XP", value: "320" },
      { label: "Weekly XP", value: "180" },
      { label: "Streak", value: "4 din" },
    ]);

    const hindi = buildProfileCardModel(profile({ displayName: "  अभिनय  " }));
    expect(hindi.avatarInitial).toBe("अ");
    expect(buildProfileCardModel(profile({ displayName: "   " })).avatarInitial).toBe("P");
  });
});
