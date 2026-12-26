import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { levelInfo, XP_RULES } from "@/lib/game";
import type { ProfileRow } from "@/types/database";
import { getProgressSummary, type ProgressSummary } from "@/features/progress/server/service";
import { getProfileRow, upsertProfileRow } from "./store";

export interface ProfilePayload {
  id: string;
  displayName: string;
  avatar: string;
  streak: number;
  longestStreak: number;
  freezes: number;
  lastReadDay: string | null;
  createdAt: string;
  totalXp: number;
  weeklyXp: number;
  level: {
    level: number;
    title: string;
    emoji: string;
    minXp: number;
    progress: number;
    next: { level: number; title: string; minXp: number } | null;
  };
  today: {
    dayKey: string;
    weekKey: string;
    xp: number;
    minutesXp: number;
    minutesXpCap: number;
    minutesXpRemaining: number;
    finishXp: number;
    quizXp: number;
    questXp: number;
  };
}

export function buildProfilePayload(profile: ProfileRow, summary: ProgressSummary): ProfilePayload {
  const level = levelInfo(summary.totalXp);
  return {
    id: profile.id,
    displayName: profile.display_name,
    avatar: profile.avatar,
    streak: profile.streak,
    longestStreak: profile.longest_streak,
    freezes: profile.freezes,
    lastReadDay: profile.last_read_day,
    createdAt: profile.created_at,
    totalXp: summary.totalXp,
    weeklyXp: summary.weeklyXp,
    level: {
      level: level.current.level,
      title: level.current.title,
      emoji: level.current.emoji,
      minXp: level.current.minXp,
      progress: level.progress,
      next: level.next
        ? { level: level.next.level, title: level.next.title, minXp: level.next.minXp }
        : null,
    },
    today: {
      dayKey: summary.dayKey,
      weekKey: summary.weekKey,
      xp: summary.todayXp,
      minutesXp: summary.todayMinutesXp,
      minutesXpCap: XP_RULES.maxMinutesXpPerDay,
      minutesXpRemaining: Math.max(0, XP_RULES.maxMinutesXpPerDay - summary.todayMinutesXp),
      finishXp: summary.todayFinishXp,
      quizXp: summary.todayQuizXp,
      questXp: summary.todayQuestXp,
    },
  };
}

export async function getProfilePayload(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<ProfilePayload | null> {
  const [profile, summary] = await Promise.all([
    getProfileRow(supabase, userId),
    getProgressSummary(supabase, userId, now),
  ]);
  if (!profile) return null;
  return buildProfilePayload(profile, summary);
}

export async function saveProfile(
  supabase: SupabaseClient,
  userId: string,
  input: { displayName: string; avatar: string }
): Promise<ProfilePayload> {
  const [profile, summary] = await Promise.all([
    upsertProfileRow(supabase, userId, input),
    getProgressSummary(supabase, userId),
  ]);
  return buildProfilePayload(profile, summary);
}
