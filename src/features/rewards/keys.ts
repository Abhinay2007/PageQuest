/** Canonical idempotency keys for XP ledger rows (`xp_events.ref_key`). */
export const rewardRefKeys = {
  readingSession: (sessionId: string) => `reading:${sessionId}`,
  passageFinish: (passageId: string, dayKey: string) => `finish:${passageId}:${dayKey}`,
  quizAttempt: (passageId: string, dayKey: string) => `quiz:${passageId}:${dayKey}`,
  dailyQuest: (dayKey: string, questId: string) => `quest:${dayKey}:${questId}`,
} as const;
