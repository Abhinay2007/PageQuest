import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isLang, type Lang } from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { wordExplanationCacheKey } from "@/lib/cache/keys";
import { singleflight } from "@/lib/cache/singleflight";
import { generateWordExplanation, type WordExplanation } from "@/lib/sarvam/vocabulary";
import { throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { WORD_MAX_CHARS } from "@/features/vocabulary/constants";
import { resolvePassageForUser } from "@/features/reading/server/passages";

export interface WordExplanationResult {
  word: string;
  passageId: string;
  language: Lang;
  meaning: string;
  example: string;
  cached: boolean;
}

export interface SavedWord {
  id: string;
  word: string;
  passageId: string | null;
  language: Lang | null;
  meaning: string;
  example: string;
  createdAt: string;
}

function cleanWord(raw: string): string {
  const cleaned = raw
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) {
    throw new ApiError(422, "INVALID_WORD", "Sahi shabd chuno.");
  }
  if (cleaned.length > WORD_MAX_CHARS) {
    throw new ApiError(422, "INVALID_WORD", "Shabd bahut lamba hai.");
  }
  return cleaned;
}

function findWordSentence(paragraphs: string[], word: string): string | null {
  const needle = word.toLocaleLowerCase();
  for (const paragraph of paragraphs) {
    if (!paragraph.toLocaleLowerCase().includes(needle)) continue;
    const sentences = paragraph
      .split(/(?<=[.!?।])\s+/)
      .map((sentence) => sentence.trim())
      .filter(Boolean);
    const match = sentences.find((sentence) => sentence.toLocaleLowerCase().includes(needle));
    if (match) return match;
    const index = paragraph.toLocaleLowerCase().indexOf(needle);
    return paragraph.slice(Math.max(0, index - 160), Math.min(paragraph.length, index + word.length + 160));
  }
  return null;
}

async function loadCachedExplanation(
  supabase: SupabaseClient,
  hash: string
): Promise<Pick<WordExplanation, "meaning" | "example"> | null> {
  const { data, error } = await supabase
    .from("word_cache")
    .select("meaning, example")
    .eq("hash", hash)
    .maybeSingle();
  throwDbError(error, "load word cache");
  if (!data?.meaning || !data?.example) return null;
  return { meaning: data.meaning as string, example: data.example as string };
}

export async function explainWord(
  supabase: SupabaseClient,
  userId: string,
  input: { word: string; passageId: string },
  now: Date = new Date()
): Promise<WordExplanationResult> {
  const word = cleanWord(input.word);
  const passage = await resolvePassageForUser(supabase, userId, input.passageId);
  const sentence = findWordSentence(passage.paragraphs, word);
  if (!sentence) {
    throw new ApiError(400, "WORD_NOT_IN_PASSAGE", "Yeh shabd is passage me nahi mila.");
  }

  // Resolve the cache key without requiring SARVAM_API_KEY so previously cached
  // explanations stay available when the key is missing/invalid.
  const model = process.env.SARVAM_LLM_MODEL?.trim() || "sarvam-105b-conversations";
  const hash = wordExplanationCacheKey({
    word,
    passageId: passage.id,
    language: passage.lang,
    model,
  });

  const cached = await loadCachedExplanation(supabase, hash);
  if (cached) {
    return {
      word,
      passageId: passage.id,
      language: passage.lang,
      meaning: cached.meaning,
      example: cached.example,
      cached: true,
    };
  }

  let joinedCache = false;
  const explanation = await singleflight(`word-explain:${hash}`, async () => {
    // A concurrent request may have populated the cache before this loader started.
    const again = await loadCachedExplanation(supabase, hash);
    if (again) {
      joinedCache = true;
      return again;
    }
    await consumeAiQuota(supabase, userId, "word_explain", { now });
    const generated = await generateWordExplanation({
      word,
      passageTitle: passage.title,
      sentence,
      language: passage.lang,
    });
    const { error: saveError } = await supabase.from("word_cache").upsert(
      {
        hash,
        word,
        passage_id: passage.id,
        language: passage.lang,
        meaning: generated.meaning,
        example: generated.example,
        model,
      },
      { onConflict: "hash" }
    );
    throwDbError(saveError, "save word cache");
    return generated;
  });

  return {
    word,
    passageId: passage.id,
    language: passage.lang,
    meaning: explanation.meaning,
    example: explanation.example,
    cached: joinedCache,
  };
}

export async function saveWord(
  supabase: SupabaseClient,
  userId: string,
  input: { word: string; passageId: string },
  now: Date = new Date()
): Promise<{ item: SavedWord; cachedExplanation: boolean }> {
  const explanation = await explainWord(supabase, userId, input, now);
  const { data, error } = await supabase
    .from("word_bank")
    .upsert(
      {
        user_id: userId,
        word: explanation.word,
        passage_id: explanation.passageId,
        language: explanation.language,
        meaning: explanation.meaning,
        example: explanation.example,
      },
      { onConflict: "user_id,word,passage_id" }
    )
    .select("*")
    .single();
  throwDbError(error, "save word to word bank");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Shabd save nahi ho paya.");
  }
  return {
    item: {
      id: data.id as string,
      word: data.word as string,
      passageId: (data.passage_id as string | null) ?? null,
      language: isLang(data.language) ? data.language : explanation.language,
      meaning: data.meaning as string,
      example: data.example as string,
      createdAt: data.created_at as string,
    },
    cachedExplanation: explanation.cached,
  };
}

export async function listWords(
  supabase: SupabaseClient,
  userId: string
): Promise<SavedWord[]> {
  const { data, error } = await supabase
    .from("word_bank")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  throwDbError(error, "list word bank");
  return (data ?? []).map((row) => ({
    id: row.id as string,
    word: row.word as string,
    passageId: (row.passage_id as string | null) ?? null,
    language: isLang(row.language) ? row.language : null,
    meaning: row.meaning as string,
    example: row.example as string,
    createdAt: row.created_at as string,
  }));
}

export async function deleteWord(
  supabase: SupabaseClient,
  userId: string,
  wordId: string
): Promise<void> {
  if (!isUuid(wordId)) {
    throw new ApiError(404, "WORD_NOT_FOUND", "Yeh shabd collection me nahi mila.");
  }
  const { data, error } = await supabase
    .from("word_bank")
    .delete()
    .eq("id", wordId)
    .eq("user_id", userId)
    .select("id");
  throwDbError(error, "delete saved word");
  if (!data || data.length === 0) {
    throw new ApiError(404, "WORD_NOT_FOUND", "Yeh shabd collection me nahi mila.");
  }
}
