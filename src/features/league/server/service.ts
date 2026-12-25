import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { weekEndInstant, weekKeyAt, weekStartInstant } from "@/lib/game";
import { throwDbError } from "@/lib/supabase/errors";
import type { WeeklyLeaderboardRow, WeeklyRankRow } from "@/types/database";

const LEADERBOARD_LIMIT = 50;

export interface LeagueEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatar: string;
  weeklyXp: number;
  isMe: boolean;
}

export interface LeaguePayload {
  weekKey: string;
  weekStartsAt: string;
  weekEndsAt: string;
  resetsInSeconds: number;
  leaderboard: LeagueEntry[];
  me: { rank: number | null; weeklyXp: number } | null;
}

export async function getWeeklyLeague(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<LeaguePayload> {
  const weekKey = weekKeyAt(now);
  const weekStart = weekStartInstant(weekKey);
  const weekEnd = weekEndInstant(weekKey);

  const [boardResult, rankResult] = await Promise.all([
    supabase.rpc("get_weekly_leaderboard", {
      p_week_key: weekKey,
      p_limit: LEADERBOARD_LIMIT,
    }),
    supabase.rpc("get_user_weekly_rank", {
      p_user_id: userId,
      p_week_key: weekKey,
    }),
  ]);
  throwDbError(boardResult.error, "load weekly leaderboard");
  throwDbError(rankResult.error, "load user weekly rank");

  const boardRows = (Array.isArray(boardResult.data) ? boardResult.data : []) as WeeklyLeaderboardRow[];
  const leaderboard: LeagueEntry[] = boardRows.map((row) => ({
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name,
    avatar: row.avatar,
    weeklyXp: Number(row.weekly_xp),
    isMe: row.user_id === userId,
  }));

  const rankRows = (Array.isArray(rankResult.data) ? rankResult.data : []) as WeeklyRankRow[];
  const myRow = rankRows[0];
  const me = myRow
    ? { rank: Number(myRow.rank), weeklyXp: Number(myRow.weekly_xp) }
    : { rank: null, weeklyXp: 0 };

  return {
    weekKey,
    weekStartsAt: weekStart.toISOString(),
    weekEndsAt: weekEnd.toISOString(),
    resetsInSeconds: Math.max(0, Math.floor((weekEnd.getTime() - now.getTime()) / 1000)),
    leaderboard,
    me,
  };
}
