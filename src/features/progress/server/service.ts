import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { applyQualifyingDay, dayKeyAt, weekKeyAt } from "@/lib/game";
import { throwDbError } from "@/lib/supabase/errors";
import type { ProgressSummaryRow, XpEventKind } from "@/types/database";
import { getProfileRow } from "@/features/profile/server/store";

export interface ProgressSummary {
  dayKey: string;
  weekKey: string;
  totalXp: number;
  weeklyXp: number;
  todayXp: number;
  todayMinutesXp: number;
  todayFinishXp: number;
  todayQuizXp: number;
  todayQuestXp: number;
}

export async function getProgressSummary(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<ProgressSummary> {
  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);

  const { data, error } = await supabase.rpc("get_user_progress_summary", {
    p_user_id: userId,
    p_day_key: dayKey,
    p_week_key: weekKey,
  });
  throwDbError(error, "load progress summary");

  const row = (Array.isArray(data) ? data[0] : data) as ProgressSummaryRow | undefined;
  if (!row) {
    throw new ApiError(500, "DATABASE_ERROR", "Progress load nahi ho paya — thodi der baad try karo.");
  }

  return {
    dayKey,
    weekKey,
    totalXp: Number(row.total_xp ?? 0),
    weeklyXp: Number(row.weekly_xp ?? 0),
    todayXp: Number(row.today_xp ?? 0),
    todayMinutesXp: Number(row.today_minutes_xp ?? 0),
    todayFinishXp: Number(row.today_finish_xp ?? 0),
    todayQuizXp: Number(row.today_quiz_xp ?? 0),
    todayQuestXp: Number(row.today_quest_xp ?? 0),
  };
}

export interface AwardXpInput {
  userId: string;
  kind: XpEventKind;
  points: number;
  passageId?: string | null;
  dayKey: string;
  weekKey: string;
  refKey: string;
  metadata?: Record<string, unknown>;
}

export async function awardXp(
  supabase: SupabaseClient,
  input: AwardXpInput
): Promise<{ awarded: number; duplicate: boolean }> {
  const { data, error } = await supabase.rpc("award_xp_event", {
    p_user_id: input.userId,
    p_kind: input.kind,
    p_points: Math.trunc(input.points),
    p_passage_id: input.passageId ?? null,
    p_day_key: input.dayKey,
    p_week_key: input.weekKey,
    p_ref_key: input.refKey,
    p_metadata: input.metadata ?? {},
  });
  throwDbError(error, "award xp");

  const row = (Array.isArray(data) ? data[0] : data) as
    | { awarded?: number | string; duplicate?: boolean }
    | undefined;
  return {
    awarded: Number(row?.awarded ?? 0),
    duplicate: Boolean(row?.duplicate),
  };
}

export interface StreakResult {
  streak: number;
  longestStreak: number;
  freezes: number;
  lastReadDay: string | null;
  qualifiedToday: boolean;
  freezeUsed: boolean;
  freezeEarned: boolean;
  message: string | null;
}

const MAX_STREAK_UPDATE_ATTEMPTS = 5;

/** Server-authoritative streak update for a qualifying action on `dayKey`. */
export async function maybeQualifyStreak(
  supabase: SupabaseClient,
  userId: string,
  dayKey: string
): Promise<StreakResult> {
  for (let attempt = 0; attempt < MAX_STREAK_UPDATE_ATTEMPTS; attempt++) {
    const profile = await getProfileRow(supabase, userId);
    if (!profile) {
      throw new ApiError(409, "PROFILE_REQUIRED", "Pehle apna profile banao.");
    }

    const transition = applyQualifyingDay(
      {
        streak: profile.streak,
        longestStreak: profile.longest_streak,
        freezes: profile.freezes,
        lastReadDay: profile.last_read_day,
      },
      dayKey
    );

    if (!transition.qualifiedToday) {
      return {
        streak: profile.streak,
        longestStreak: profile.longest_streak,
        freezes: profile.freezes,
        lastReadDay: profile.last_read_day,
        qualifiedToday: false,
        freezeUsed: false,
        freezeEarned: false,
        message: null,
      };
    }

    // Optimistic lock on updated_at: a concurrent qualifying action either already
    // applied today's transition (retry falls into the no-op branch) or we recompute.
    const { data, error } = await supabase
      .from("profiles")
      .update({
        streak: transition.streak,
        longest_streak: transition.longestStreak,
        freezes: transition.freezes,
        last_read_day: transition.lastReadDay,
      })
      .eq("id", userId)
      .eq("updated_at", profile.updated_at)
      .select("id")
      .maybeSingle();
    throwDbError(error, "update streak");
    if (!data) continue;

    return {
      streak: transition.streak,
      longestStreak: transition.longestStreak,
      freezes: transition.freezes,
      lastReadDay: transition.lastReadDay,
      qualifiedToday: transition.qualifiedToday,
      freezeUsed: transition.freezeUsed,
      freezeEarned: transition.freezeEarned,
      message: transition.message,
    };
  }

  throw new ApiError(409, "STREAK_CONFLICT", "Streak update nahi ho paya — phir try karo.");
}
