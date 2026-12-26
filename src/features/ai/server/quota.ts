import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt } from "@/lib/game";
import { throwDbError } from "@/lib/supabase/errors";

export type AiQuotaKind =
  | "quiz_generate"
  | "translate"
  | "tts"
  | "speech"
  | "prism"
  | "feedback"
  | "quests"
  | "word_explain"
  | "document_parse"
  | "dictate"
  | "embed";

/** Daily per-user AI caps. Cached content never consumes quota. */
export const AI_DAILY_LIMITS: Record<AiQuotaKind, number> = {
  quiz_generate: 20,
  translate: 60,
  tts: 60,
  speech: 40,
  prism: 80,
  feedback: 60,
  quests: 5,
  word_explain: 40,
  document_parse: 5,
  dictate: 40,
  embed: 60,
};

/**
 * Non-mutating preflight check for callers that must validate a chargeable
 * upstream request before consuming quota. `consumeAiQuota` remains the atomic
 * enforcement point.
 */
export async function assertAiQuotaAvailable(
  supabase: SupabaseClient,
  userId: string,
  kind: AiQuotaKind,
  options: { amount?: number; now?: Date } = {}
): Promise<void> {
  const amount = Math.max(1, Math.trunc(options.amount ?? 1));
  const limit = AI_DAILY_LIMITS[kind];
  const dayKey = dayKeyAt(options.now ?? new Date());
  const { data, error } = await supabase
    .from("ai_usage")
    .select("request_count")
    .eq("user_id", userId)
    .eq("day_key", dayKey)
    .eq("kind", kind)
    .maybeSingle();
  throwDbError(error, `check AI quota (${kind})`);
  const used = Number(data?.request_count ?? 0);
  if (amount > limit || used + amount > limit) {
    throw new ApiError(
      429,
      "AI_DAILY_LIMIT",
      "Aaj ki AI limit khatam ho gayi — kal phir try karo."
    );
  }
}

export async function consumeAiQuota(
  supabase: SupabaseClient,
  userId: string,
  kind: AiQuotaKind,
  options: { amount?: number; now?: Date } = {}
): Promise<void> {
  const amount = Math.max(1, Math.trunc(options.amount ?? 1));
  const dayKey = dayKeyAt(options.now ?? new Date());
  const { data, error } = await supabase.rpc("consume_ai_quota", {
    p_user_id: userId,
    p_day_key: dayKey,
    p_kind: kind,
    p_limit: AI_DAILY_LIMITS[kind],
    p_amount: amount,
  });
  throwDbError(error, `consume AI quota (${kind})`);
  if (data !== true) {
    throw new ApiError(
      429,
      "AI_DAILY_LIMIT",
      "Aaj ki AI limit khatam ho gayi — kal phir try karo."
    );
  }
}
