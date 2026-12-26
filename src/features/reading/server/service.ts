import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import {
  dayEndInstant,
  dayKeyAt,
  dayStartInstant,
  STREAK_RULES,
  weekKeyAt,
  secondsQualifyForStreak,
} from "@/lib/game";
import { throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import {
  getProgressSummary,
  maybeQualifyStreak,
  type ProgressSummary,
  type StreakResult,
} from "@/features/progress/server/service";
import { rewardRefKeys } from "@/features/rewards/keys";
import { grantPassageFinish, grantReadingMinutes } from "@/features/rewards/server/grants";
import { resolvePassageForUser } from "./passages";

export interface StartSessionResult {
  sessionId: string;
  passageId: string;
  startedAt: string;
  serverTime: string;
}

export async function startReadingSession(
  supabase: SupabaseClient,
  userId: string,
  passageId: string
): Promise<StartSessionResult> {
  const passage = await resolvePassageForUser(supabase, userId, passageId);
  const now = new Date();
  const { data, error } = await supabase.rpc("start_reading_session", {
    p_user_id: userId,
    p_passage_id: passage.id,
    p_now: now.toISOString(),
  });
  throwDbError(error, "start reading session");
  const row = (Array.isArray(data) ? data[0] : data) as
    | { session_id?: string; passage_id?: string; started_at?: string }
    | undefined;
  if (!row?.session_id || !row.passage_id || !row.started_at) {
    throw new ApiError(500, "DATABASE_ERROR", "Reading session shuru nahi ho paya.");
  }
  return {
    sessionId: row.session_id,
    passageId: row.passage_id,
    startedAt: row.started_at,
    serverTime: now.toISOString(),
  };
}

export interface CompleteSessionResult {
  sessionId: string;
  passageId: string;
  activeSeconds: number;
  xpAwarded: number;
  alreadyCompleted: boolean;
  streakQualified: boolean;
  streak: StreakResult | null;
  message: string | null;
  progress: ProgressSummary;
}

export async function completeReadingSession(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  clientActiveSeconds: number,
  now: Date = new Date()
): Promise<CompleteSessionResult> {
  if (!isUuid(sessionId)) {
    throw new ApiError(404, "SESSION_NOT_FOUND", "Yeh reading session nahi mila.");
  }

  const { data, error } = await supabase.rpc("complete_reading_session", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_client_active_seconds: Math.max(0, Math.trunc(clientActiveSeconds)),
    p_now: now.toISOString(),
  });
  throwDbError(error, "complete reading session");
  const row = (Array.isArray(data) ? data[0] : data) as
    | {
        outcome?: string;
        session_id?: string;
        passage_id?: string;
        active_seconds?: number | null;
        status?: string;
        completed_at?: string | null;
      }
    | undefined;
  if (!row?.outcome) {
    throw new ApiError(500, "DATABASE_ERROR", "Reading session save nahi ho paya.");
  }
  if (row.outcome === "not_found" || !row.session_id || !row.passage_id) {
    throw new ApiError(404, "SESSION_NOT_FOUND", "Yeh reading session nahi mila.");
  }
  if (row.outcome === "abandoned") {
    throw new ApiError(
      409,
      "SESSION_ABANDONED",
      "Yeh reading session band ho chuka hai — naya session shuru karo."
    );
  }

  const activeSeconds = Math.max(0, Number(row.active_seconds ?? 0));
  const alreadyCompleted = row.outcome === "already";
  const sessionDayKey = row.completed_at ? dayKeyAt(new Date(row.completed_at)) : dayKeyAt(now);
  const currentDayKey = dayKeyAt(now);

  let xpAwarded = 0;
  if (alreadyCompleted) {
    const { data: xpRow, error: xpError } = await supabase
      .from("xp_events")
      .select("points")
      .eq("user_id", userId)
      .eq("ref_key", rewardRefKeys.readingSession(row.session_id))
      .maybeSingle();
    throwDbError(xpError, "load session xp");
    xpAwarded = Number(xpRow?.points ?? 0);
  } else {
    const award = await grantReadingMinutes(supabase, {
      userId,
      sessionId: row.session_id,
      passageId: row.passage_id,
      activeSeconds,
      dayKey: currentDayKey,
      weekKey: weekKeyAt(now),
    });
    xpAwarded = award.awarded;
  }

  const streakQualified = secondsQualifyForStreak(activeSeconds);
  // Reconcile today's streak even on an idempotent retry; never qualify a past
  // day by replaying an old completed session today.
  const streak =
    streakQualified && (!alreadyCompleted || sessionDayKey === currentDayKey)
      ? await maybeQualifyStreak(supabase, userId, alreadyCompleted ? currentDayKey : sessionDayKey)
      : null;

  return {
    sessionId: row.session_id,
    passageId: row.passage_id,
    activeSeconds,
    xpAwarded,
    alreadyCompleted,
    streakQualified,
    streak,
    message: streak?.message ?? null,
    progress: await getProgressSummary(supabase, userId, now),
  };
}

export interface FinishPassageResult {
  passageId: string;
  completions: number;
  xpAwarded: number;
  alreadyAwardedToday: boolean;
  streak: StreakResult;
  message: string | null;
  progress: ProgressSummary;
}

export async function finishPassage(
  supabase: SupabaseClient,
  userId: string,
  passageId: string,
  now: Date = new Date()
): Promise<FinishPassageResult> {
  const passage = await resolvePassageForUser(supabase, userId, passageId);
  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);

  // Finishing is only valid after a real qualifying reading/listening session
  // for this passage today — blocks instant +20 XP/streak farming.
  const { data: sessions, error: sessionError } = await supabase
    .from("reading_sessions")
    .select("id")
    .eq("user_id", userId)
    .eq("passage_id", passage.id)
    .eq("status", "completed")
    .gte("completed_at", dayStartInstant(dayKey).toISOString())
    .lt("completed_at", dayEndInstant(dayKey).toISOString())
    .gte("active_seconds", STREAK_RULES.minSessionSeconds)
    .limit(1);
  throwDbError(sessionError, "load qualifying reading session");
  if (!sessions || sessions.length === 0) {
    const minimumMinutes = Math.round(STREAK_RULES.minSessionSeconds / 60);
    throw new ApiError(
      409,
      "READING_SESSION_REQUIRED",
      `Pehle is passage ko kam se kam ${minimumMinutes} minute padho ya suno, phir finish karo.`
    );
  }

  const { data: completionData, error: completionError } = await supabase.rpc(
    "record_passage_completion",
    {
      p_user_id: userId,
      p_passage_id: passage.id,
      p_day_key: dayKey,
      p_now: now.toISOString(),
    }
  );
  throwDbError(completionError, "record passage completion");
  const completionRow = (Array.isArray(completionData) ? completionData[0] : completionData) as
    | { completions?: number | null }
    | undefined;
  const completions = Math.max(1, Number(completionRow?.completions ?? 1));

  const award = await grantPassageFinish(supabase, {
    userId,
    passageId: passage.id,
    completions,
    dayKey,
    weekKey,
  });
  const streak = await maybeQualifyStreak(supabase, userId, dayKey);

  return {
    passageId: passage.id,
    completions,
    xpAwarded: award.awarded,
    alreadyAwardedToday: award.duplicate,
    streak,
    message: streak.message,
    progress: await getProgressSummary(supabase, userId, now),
  };
}
