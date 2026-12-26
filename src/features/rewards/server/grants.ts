import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { quizXpAward, XP_RULES } from "@/lib/game";
import { awardXp } from "@/features/progress/server/service";
import { rewardRefKeys } from "@/features/rewards/keys";

export interface AwardOutcome {
  awarded: number;
  duplicate: boolean;
}

const NO_AWARD: AwardOutcome = { awarded: 0, duplicate: false };

export async function grantReadingMinutes(
  supabase: SupabaseClient,
  input: {
    userId: string;
    sessionId: string;
    passageId: string;
    activeSeconds: number;
    dayKey: string;
    weekKey: string;
  }
): Promise<AwardOutcome> {
  const minutes = Math.floor(input.activeSeconds / 60);
  const requestedPoints = minutes * XP_RULES.perMinute;
  if (requestedPoints <= 0) return NO_AWARD;
  return awardXp(supabase, {
    userId: input.userId,
    kind: "minutes",
    points: requestedPoints,
    passageId: input.passageId,
    dayKey: input.dayKey,
    weekKey: input.weekKey,
    refKey: rewardRefKeys.readingSession(input.sessionId),
    metadata: { activeSeconds: input.activeSeconds, minutes },
  });
}

export async function grantPassageFinish(
  supabase: SupabaseClient,
  input: {
    userId: string;
    passageId: string;
    completions: number;
    dayKey: string;
    weekKey: string;
  }
): Promise<AwardOutcome> {
  return awardXp(supabase, {
    userId: input.userId,
    kind: "finish",
    points: XP_RULES.finishPassage,
    passageId: input.passageId,
    dayKey: input.dayKey,
    weekKey: input.weekKey,
    refKey: rewardRefKeys.passageFinish(input.passageId, input.dayKey),
    metadata: { completions: input.completions },
  });
}

export async function grantQuizXp(
  supabase: SupabaseClient,
  input: {
    userId: string;
    passageId: string;
    score: number;
    dayKey: string;
    weekKey: string;
    metadata?: Record<string, unknown>;
  }
): Promise<AwardOutcome> {
  const requestedPoints = quizXpAward(input.score);
  if (requestedPoints <= 0) return NO_AWARD;
  return awardXp(supabase, {
    userId: input.userId,
    kind: "quiz",
    points: requestedPoints,
    passageId: input.passageId,
    dayKey: input.dayKey,
    weekKey: input.weekKey,
    refKey: rewardRefKeys.quizAttempt(input.passageId, input.dayKey),
    metadata: { ...input.metadata, score: input.score },
  });
}

export async function grantQuestXp(
  supabase: SupabaseClient,
  input: {
    userId: string;
    questId: string;
    questType: string;
    dayKey: string;
    weekKey: string;
  }
): Promise<AwardOutcome> {
  return awardXp(supabase, {
    userId: input.userId,
    kind: "quest",
    points: XP_RULES.dailyQuest,
    passageId: null,
    dayKey: input.dayKey,
    weekKey: input.weekKey,
    refKey: rewardRefKeys.dailyQuest(input.dayKey, input.questId),
    metadata: { questId: input.questId, type: input.questType },
  });
}
