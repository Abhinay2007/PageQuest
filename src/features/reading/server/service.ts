import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt, weekKeyAt, secondsQualifyForStreak, XP_RULES } from "@/lib/game";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { ReadingSessionRow } from "@/types/database";
import {
  awardXp,
  getProgressSummary,
  maybeQualifyStreak,
  type ProgressSummary,
  type StreakResult,
} from "@/features/progress/server/service";
import { resolvePassageForUser } from "./passages";

/** A single foreground reading session can count at most 2 hours of active time. */
const MAX_SESSION_SECONDS = 2 * 60 * 60;
/** Small tolerance for client/server clock skew. */
const CLOCK_GRACE_SECONDS = 5;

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
  const { data, error } = await supabase
    .from("reading_sessions")
    .insert({
      user_id: userId,
      passage_id: passage.id,
      started_at: now.toISOString(),
      status: "active",
    })
    .select("id, started_at")
    .single();
  throwDbError(error, "start reading session");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Reading session shuru nahi ho paya.");
  }
  return {
    sessionId: data.id as string,
    passageId: passage.id,
    startedAt: data.started_at as string,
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
  const { data: sessionData, error: sessionError } = await supabase
    .from("reading_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(sessionError, "load reading session");
  if (!sessionData) {
    throw new ApiError(404, "SESSION_NOT_FOUND", "Yeh reading session nahi mila.");
  }
  const session = sessionData as ReadingSessionRow;

  if (session.status === "completed") {
    const { data: xpRow, error: xpError } = await supabase
      .from("xp_events")
      .select("points")
      .eq("user_id", userId)
      .eq("ref_key", `reading:${session.id}`)
      .maybeSingle();
    throwDbError(xpError, "load session xp");
    return {
      sessionId: session.id,
      passageId: session.passage_id,
      activeSeconds: session.active_seconds ?? 0,
      xpAwarded: Number(xpRow?.points ?? 0),
      alreadyCompleted: true,
      streakQualified: false,
      streak: null,
      message: null,
      progress: await getProgressSummary(supabase, userId, now),
    };
  }

  const startedMs = Date.parse(session.started_at);
  const elapsedSeconds = Number.isFinite(startedMs)
    ? Math.max(0, Math.floor((now.getTime() - startedMs) / 1000))
    : 0;
  const effectiveSeconds = Math.min(
    Math.max(0, Math.trunc(clientActiveSeconds)),
    elapsedSeconds + CLOCK_GRACE_SECONDS,
    MAX_SESSION_SECONDS
  );

  const { error: updateError } = await supabase
    .from("reading_sessions")
    .update({
      status: "completed",
      completed_at: now.toISOString(),
      active_seconds: effectiveSeconds,
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
  throwDbError(updateError, "complete reading session");

  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const minutes = Math.floor(effectiveSeconds / 60);
  const requestedPoints = minutes * XP_RULES.perMinute;

  const award =
    requestedPoints > 0
      ? await awardXp(supabase, {
          userId,
          kind: "minutes",
          points: requestedPoints,
          passageId: session.passage_id,
          dayKey,
          weekKey,
          refKey: `reading:${sessionId}`,
          metadata: { activeSeconds: effectiveSeconds, minutes },
        })
      : { awarded: 0, duplicate: false };

  const streakQualified = secondsQualifyForStreak(effectiveSeconds);
  const streak = streakQualified ? await maybeQualifyStreak(supabase, userId, dayKey) : null;

  return {
    sessionId,
    passageId: session.passage_id,
    activeSeconds: effectiveSeconds,
    xpAwarded: award.awarded,
    alreadyCompleted: false,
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

  const { data: existingData, error: existingError } = await supabase
    .from("passage_completions")
    .select("completions")
    .eq("user_id", userId)
    .eq("passage_id", passage.id)
    .maybeSingle();
  throwDbError(existingError, "load passage completion");

  let completions: number;
  if (existingData) {
    completions = Number(existingData.completions) + 1;
    const { error } = await supabase
      .from("passage_completions")
      .update({ completions, last_completed_at: now.toISOString() })
      .eq("user_id", userId)
      .eq("passage_id", passage.id);
    throwDbError(error, "update passage completion");
  } else {
    completions = 1;
    const { error } = await supabase.from("passage_completions").insert({
      user_id: userId,
      passage_id: passage.id,
      first_completed_at: now.toISOString(),
      last_completed_at: now.toISOString(),
      completions: 1,
    });
    if (isUniqueViolation(error)) {
      const { data: retryData, error: retryError } = await supabase
        .from("passage_completions")
        .select("completions")
        .eq("user_id", userId)
        .eq("passage_id", passage.id)
        .maybeSingle();
      throwDbError(retryError, "reload passage completion");
      completions = Number(retryData?.completions ?? 0) + 1;
      const { error: retryUpdateError } = await supabase
        .from("passage_completions")
        .update({ completions, last_completed_at: now.toISOString() })
        .eq("user_id", userId)
        .eq("passage_id", passage.id);
      throwDbError(retryUpdateError, "update passage completion after race");
    } else {
      throwDbError(error, "insert passage completion");
    }
  }

  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const award = await awardXp(supabase, {
    userId,
    kind: "finish",
    points: XP_RULES.finishPassage,
    passageId: passage.id,
    dayKey,
    weekKey,
    refKey: `finish:${passage.id}:${dayKey}`,
    metadata: { completions },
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
