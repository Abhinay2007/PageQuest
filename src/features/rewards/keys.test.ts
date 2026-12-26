import { describe, expect, it } from "vitest";
import { rewardRefKeys } from "./keys";

describe("rewardRefKeys", () => {
  it("namespaces every grant source so ledger keys never collide", () => {
    const keys = [
      rewardRefKeys.readingSession("s1"),
      rewardRefKeys.passageFinish("p1", "2026-01-01"),
      rewardRefKeys.quizAttempt("p1", "2026-01-01"),
      rewardRefKeys.dailyQuest("2026-01-01", "q1"),
    ];
    expect(keys).toEqual([
      "reading:s1",
      "finish:p1:2026-01-01",
      "quiz:p1:2026-01-01",
      "quest:2026-01-01:q1",
    ]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is stable across calls and changes when its inputs change", () => {
    expect(rewardRefKeys.quizAttempt("p1", "2026-01-01")).toBe(
      rewardRefKeys.quizAttempt("p1", "2026-01-01")
    );
    expect(rewardRefKeys.quizAttempt("p1", "2026-01-01")).not.toBe(
      rewardRefKeys.quizAttempt("p1", "2026-01-02")
    );
    expect(rewardRefKeys.dailyQuest("2026-01-01", "q1")).not.toBe(
      rewardRefKeys.dailyQuest("2026-01-01", "q2")
    );
  });
});
