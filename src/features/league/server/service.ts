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

  const { data: boardData, error: boardError } = await supabase.rpc("get_weekly_leaderboard", {
    p_week_key: weekKey,
    p_limit: LEADERBOARD_LIMIT,
  });
  throwDbError(boardError, "load weekly leaderboard");

  const boardRows = (Array.isArray(boardData) ? boardData : []) as WeeklyLeaderboardRow[];
  const leaderboard: LeagueEntry[] = boardRows.map((row) => ({
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name,
    avatar: row.avatar,
    weeklyXp: Number(row.weekly_xp),
    isMe: row.user_id === userId,
  }));

  const myEntry = leaderboard.find((entry) => entry.isMe);
  let me: LeaguePayload["me"];
  if (myEntry) {
    me = { rank: myEntry.rank, weeklyXp: myEntry.weeklyXp };
  } else if (boardRows.length < LEADERBOARD_LIMIT) {
    // The whole leaderboard fits; the user has no weekly XP row.
    me = { rank: null, weeklyXp: 0 };
  } else {
    const { data: rankData, error: rankError } = await supabase.rpc("get_user_weekly_rank", {
      p_user_id: userId,
      p_week_key: weekKey,
    });
    throwDbError(rankError, "load user weekly rank");
    const rankRows = (Array.isArray(rankData) ? rankData : []) as WeeklyRankRow[];
    const myRow = rankRows[0];
    me = myRow
      ? { rank: Number(myRow.rank), weeklyXp: Number(myRow.weekly_xp) }
      : { rank: null, weeklyXp: 0 };
  }

  return {
    weekKey,
    weekStartsAt: weekStart.toISOString(),
    weekEndsAt: weekEnd.toISOString(),
    resetsInSeconds: Math.max(0, Math.floor((weekEnd.getTime() - now.getTime()) / 1000)),
    leaderboard,
    me,
  };
}
