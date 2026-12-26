import type { Lang } from "@/content/languages";

export type XpEventKind = "minutes" | "finish" | "quiz" | "quest";

export interface ProfileRow {
  id: string;
  display_name: string;
  avatar: string;
  timezone: string;
  streak: number;
  longest_streak: number;
  freezes: number;
  last_read_day: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReadingSessionRow {
  id: string;
  user_id: string;
  passage_id: string;
  started_at: string;
  completed_at: string | null;
  active_seconds: number | null;
  status: "active" | "completed" | "abandoned";
  created_at: string;
}

export interface PassageCompletionRow {
  user_id: string;
  passage_id: string;
  first_completed_at: string;
  last_completed_at: string;
  completions: number;
}

export interface QuizBankRow {
  id: string;
  passage_id: string;
  language: Lang;
  prompt_version: string;
  model: string;
  questions: unknown;
  created_at: string;
}

export interface QuizAttemptRow {
  id: string;
  user_id: string;
  quiz_id: string;
  passage_id: string;
  status: "in_progress" | "completed";
  responses: unknown;
  score: number | null;
  xp_awarded: number;
  started_at: string;
  completed_at: string | null;
}

export interface AudioCacheRow {
  hash: string;
  bucket: string;
  path: string;
  mime: string;
  model: string;
  speaker: string;
  language_code: string;
  char_count: number;
  created_at: string;
}

export interface CustomPassageRow {
  id: string;
  user_id: string;
  title: string;
  lang: Lang;
  source: "paste" | "photo";
  paragraphs: unknown;
  created_at: string;
}

export interface QuestRow {
  user_id: string;
  day_key: string;
  quests: unknown;
  model: string;
  created_at: string;
}

export interface DocumentParseJobRow {
  job_id: string;
  user_id: string;
  title: string;
  lang: Lang;
  status: "pending" | "running" | "completed" | "partially_completed" | "failed" | "rejected";
  passage_id: string | null;
  error_message: string | null;
  parsed_text: string | null;
  created_at: string;
  updated_at: string;
}

export interface PassageEmbeddingRow {
  passage_id: string;
  model: string;
  content_hash: string;
  embedding: unknown;
  created_at: string;
}

export interface ChallengeRow {
  code: string;
  creator_id: string;
  quiz_id: string;
  passage_id: string;
  creator_score: number;
  invitee_id: string | null;
  invitee_score: number | null;
  invitee_attempt_id: string | null;
  expires_at: string;
  created_at: string;
}

export interface ProgressSummaryRow {
  total_xp: number | string;
  weekly_xp: number | string;
  today_xp: number | string;
  today_minutes_xp: number | string;
  today_finish_xp: number | string;
  today_quiz_xp: number | string;
  today_quest_xp: number | string;
}

export interface WeeklyLeaderboardRow {
  rank: number | string;
  user_id: string;
  display_name: string;
  avatar: string;
  weekly_xp: number | string;
}

export interface WeeklyRankRow {
  rank: number | string;
  weekly_xp: number | string;
}
