import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PASSAGES } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { getSarvamEnv } from "@/lib/env";
import {
  dayEndInstant,
  dayKeyAt,
  dayStartInstant,
  weekEndInstant,
  weekKeyAt,
  weekStartInstant,
  XP_RULES,
} from "@/lib/game";
import {
  generateDailyQuests,
  QUEST_TYPE_CONFIG,
  questSetSchema,
  type QuestDefinition,
  type QuestGenerationContext,
  type QuestType,
} from "@/lib/sarvam/quests";
import { singleflight } from "@/lib/cache/singleflight";
import { throwDbError, isUniqueViolation } from "@/lib/supabase/errors";
import type { ProfileRow, QuestRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { getProgressSummary, type ProgressSummary } from "@/features/progress/server/service";
import { rewardRefKeys } from "@/features/rewards/keys";
import { grantQuestXp } from "@/features/rewards/server/grants";

export const QUEST_REWARD_XP = XP_RULES.dailyQuest;

export interface QuestWithProgress extends QuestDefinition {
  unit: string;
  rewardXp: number;
  progress: number;
  completed: boolean;
  rewarded: boolean;
}

export interface DailyQuestsResult {
  dayKey: string;
  model: string;
  generated: boolean;
  quests: QuestWithProgress[];
}

function parseStoredQuestSet(value: unknown): QuestDefinition[] | null {
  const parsed = questSetSchema.safeParse({ quests: value });
  return parsed.success ? parsed.data.quests : null;
}

async function loadQuestContext(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileRow,
  now: Date
): Promise<QuestGenerationContext> {
  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const dayStart = dayStartInstant(dayKey).toISOString();
  const dayEnd = dayEndInstant(dayKey).toISOString();
  const weekStart = weekStartInstant(weekKey).toISOString();
  const weekEnd = weekEndInstant(weekKey).toISOString();

  const [todaySessions, weekSessions, completions, recentQuizzes, recentWords] = await Promise.all([
    supabase
      .from("reading_sessions")
      .select("active_seconds")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("completed_at", dayStart)
      .lt("completed_at", dayEnd),
    supabase
      .from("reading_sessions")
      .select("active_seconds")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("completed_at", weekStart)
      .lt("completed_at", weekEnd),
    supabase.from("passage_completions").select("passage_id").eq("user_id", userId),
    supabase
      .from("quiz_attempts")
      .select("score")
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(5),
    supabase
      .from("word_bank")
      .select("word")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);
  throwDbError(todaySessions.error, "load today's reading sessions");
  throwDbError(weekSessions.error, "load week's reading sessions");
  throwDbError(completions.error, "load passage completions");
  throwDbError(recentQuizzes.error, "load recent quizzes");
  throwDbError(recentWords.error, "load recent words");

  const totalSeconds = (rows: { active_seconds: number | null }[] | null) =>
    (rows ?? []).reduce((sum, row) => sum + Number(row.active_seconds ?? 0), 0);

  const quizScores = (recentQuizzes.data ?? [])
    .map((row) => Number(row.score ?? 0))
    .filter((score) => Number.isFinite(score));
  const recentQuizAverage =
    quizScores.length > 0
      ? quizScores.reduce((sum, score) => sum + score, 0) / quizScores.length
      : null;

  const completedIds = new Set(
    (completions.data ?? [])
      .map((row) => row.passage_id)
      .filter((id): id is string => typeof id === "string")
  );
  const unreadPassageTitles = PASSAGES.filter((passage) => !completedIds.has(passage.id)).map(
    (passage) => passage.title
  );

  return {
    streak: profile.streak,
    todayMinutes: Math.floor(totalSeconds(todaySessions.data) / 60),
    weeklyMinutes: Math.floor(totalSeconds(weekSessions.data) / 60),
    passagesFinishedTotal: completedIds.size,
    recentQuizAverage,
    unreadPassageTitles,
    recentWords: (recentWords.data ?? [])
      .map((row) => row.word)
      .filter((word): word is string => typeof word === "string"),
  };
}

async function loadStoredQuestSet(
  supabase: SupabaseClient,
  userId: string,
  dayKey: string
): Promise<{ row: QuestRow; quests: QuestDefinition[] | null } | null> {
  const { data, error } = await supabase
    .from("quests")
    .select("*")
    .eq("user_id", userId)
    .eq("day_key", dayKey)
    .maybeSingle();
  throwDbError(error, "load daily quests");
  if (!data) return null;
  const row = data as QuestRow;
  return { row, quests: parseStoredQuestSet(row.quests) };
}

async function saveGeneratedQuestSet(
  supabase: SupabaseClient,
  userId: string,
  dayKey: string,
  existing: { row: QuestRow; quests: QuestDefinition[] | null } | null,
  set: QuestDefinition[],
  model: string,
  now: Date
): Promise<{ quests: QuestDefinition[]; model: string; generated: boolean }> {
  const payload = {
    quests: set,
    model,
    created_at: now.toISOString(),
  };

  if (existing) {
    // Replace a corrupt/legacy invalid quest set only if it is still the row
    // we read; never overwrite a valid set generated by another process.
    const { data: replaced, error: replaceError } = await supabase
      .from("quests")
      .update(payload)
      .eq("user_id", userId)
      .eq("day_key", dayKey)
      .eq("created_at", existing.row.created_at)
      .select("*")
      .maybeSingle();
    throwDbError(replaceError, "replace invalid daily quests");
    if (replaced) {
      return { quests: set, model, generated: true };
    }
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("quests")
      .insert({
        user_id: userId,
        day_key: dayKey,
        ...payload,
      })
      .select("*")
      .single();
    if (!insertError && inserted) {
      return { quests: set, model, generated: true };
    }
    if (!insertError) {
      throw new ApiError(500, "DATABASE_ERROR", "Daily quests save nahi ho paye.");
    }
    if (!isUniqueViolation(insertError)) {
      throwDbError(insertError, "save daily quests");
    }
  }

  const winner = await loadStoredQuestSet(supabase, userId, dayKey);
  if (winner?.quests) {
    return { quests: winner.quests, model: winner.row.model, generated: false };
  }
  throw new ApiError(500, "DATABASE_ERROR", "Daily quests save nahi ho paye — thodi der baad try karo.");
}

async function getOrGenerateQuestDefinitions(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileRow,
  dayKey: string,
  now: Date
): Promise<{ quests: QuestDefinition[]; model: string; generated: boolean }> {
  const initial = await loadStoredQuestSet(supabase, userId, dayKey);
  if (initial?.quests) {
    return { quests: initial.quests, model: initial.row.model, generated: false };
  }

  return singleflight(`quests:${userId}:${dayKey}`, async () => {
    const existing = await loadStoredQuestSet(supabase, userId, dayKey);
    if (existing?.quests) {
      return { quests: existing.quests, model: existing.row.model, generated: false };
    }
    if (existing) {
      console.error("[quests] cached quests failed validation; regenerating", userId, dayKey);
    }

    const context = await loadQuestContext(supabase, userId, profile, now);
    // Consume quota only when a real generation is about to run.
    await consumeAiQuota(supabase, userId, "quests", { now });
    const set = await generateDailyQuests(context);
    const model = getSarvamEnv().SARVAM_LLM_MODEL;

    return saveGeneratedQuestSet(supabase, userId, dayKey, existing, set.quests, model, now);
  });
}

async function evaluateQuests(
  supabase: SupabaseClient,
  userId: string,
  dayKey: string,
  definitions: QuestDefinition[]
): Promise<QuestWithProgress[]> {
  const dayStart = dayStartInstant(dayKey).toISOString();
  const dayEnd = dayEndInstant(dayKey).toISOString();

  const [sessions, finishEvents, quizAttempts, words, rewards] = await Promise.all([
    supabase
      .from("reading_sessions")
      .select("active_seconds")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("completed_at", dayStart)
      .lt("completed_at", dayEnd),
    supabase
      .from("xp_events")
      .select("passage_id")
      .eq("user_id", userId)
      .eq("day_key", dayKey)
      .eq("kind", "finish"),
    supabase
      .from("quiz_attempts")
      .select("score")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("completed_at", dayStart)
      .lt("completed_at", dayEnd),
    supabase
      .from("word_bank")
      .select("id")
      .eq("user_id", userId)
      .gte("created_at", dayStart)
      .lt("created_at", dayEnd),
    supabase
      .from("xp_events")
      .select("ref_key")
      .eq("user_id", userId)
      .eq("day_key", dayKey)
      .eq("kind", "quest"),
  ]);
  throwDbError(sessions.error, "evaluate reading quests");
  throwDbError(finishEvents.error, "evaluate finish quests");
  throwDbError(quizAttempts.error, "evaluate quiz quests");
  throwDbError(words.error, "evaluate word quests");
  throwDbError(rewards.error, "evaluate quest rewards");

  const totalMinutes = Math.floor(
    (sessions.data ?? []).reduce((sum, row) => sum + Number(row.active_seconds ?? 0), 0) / 60
  );
  const quizScores = (quizAttempts.data ?? []).map((row) => Number(row.score ?? 0));
  const progressByType: Record<QuestType, number> = {
    read_minutes: totalMinutes,
    finish_passage: new Set(
      (finishEvents.data ?? [])
        .map((row) => row.passage_id)
        .filter((id): id is string => typeof id === "string")
    ).size,
    quiz_correct: quizScores.reduce((sum, score) => sum + score, 0),
    perfect_quiz: quizScores.filter((score) => score === 3).length,
    save_word: (words.data ?? []).length,
  };
  const rewardRefs = new Set(
    (rewards.data ?? [])
      .map((row) => row.ref_key)
      .filter((key): key is string => typeof key === "string")
  );

  return definitions.map((quest) => {
    const rawProgress = progressByType[quest.type];
    return {
      ...quest,
      unit: QUEST_TYPE_CONFIG[quest.type].unit,
      rewardXp: QUEST_REWARD_XP,
      progress: Math.min(rawProgress, quest.target),
      completed: rawProgress >= quest.target,
      rewarded: rewardRefs.has(rewardRefKeys.dailyQuest(dayKey, quest.id)),
    };
  });
}

export async function getDailyQuests(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileRow,
  now: Date = new Date()
): Promise<DailyQuestsResult> {
  const dayKey = dayKeyAt(now);
  const { quests, model, generated } = await getOrGenerateQuestDefinitions(
    supabase,
    userId,
    profile,
    dayKey,
    now
  );
  const evaluated = await evaluateQuests(supabase, userId, dayKey, quests);
  return { dayKey, model, generated, quests: evaluated };
}

export interface ClaimQuestsResult extends DailyQuestsResult {
  xpAwarded: number;
  claimedCount: number;
  progress: ProgressSummary;
}

export async function claimDailyQuests(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileRow,
  now: Date = new Date()
): Promise<ClaimQuestsResult> {
  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const { quests, model, generated } = await getOrGenerateQuestDefinitions(
    supabase,
    userId,
    profile,
    dayKey,
    now
  );
  const before = await evaluateQuests(supabase, userId, dayKey, quests);

  let xpAwarded = 0;
  let claimedCount = 0;
  const rewardedNow = new Set<string>();
  for (const quest of before) {
    if (!quest.completed || quest.rewarded) continue;
    const award = await grantQuestXp(supabase, {
      userId,
      questId: quest.id,
      questType: quest.type,
      dayKey,
      weekKey,
    });
    if (award.awarded > 0) {
      xpAwarded += award.awarded;
      claimedCount += 1;
    }
    if (award.awarded > 0 || award.duplicate) {
      rewardedNow.add(quest.id);
    }
  }

  // Reflect freshly awarded quests without re-querying every quest metric.
  const after = before.map((quest) =>
    rewardedNow.has(quest.id) ? { ...quest, rewarded: true } : quest
  );
  const progress = await getProgressSummary(supabase, userId, now);
  return { dayKey, model, generated, quests: after, xpAwarded, claimedCount, progress };
}
