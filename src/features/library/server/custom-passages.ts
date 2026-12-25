import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { CustomPassageRow } from "@/types/database";
import { requireProfile } from "@/features/profile/server/store";
import {
  CUSTOM_PASSAGE_MAX_CHARS,
  CUSTOM_PASSAGE_MAX_COUNT,
  CUSTOM_PASSAGE_MIN_CHARS,
  CUSTOM_PASSAGE_TITLE_MAX_CHARS,
  detectPassageLanguage,
  estimatePassageMinutes,
  normalizePassageText,
  splitPassageIntoParagraphs,
} from "@/features/library/passage-text";

export interface CustomPassage {
  id: string;
  title: string;
  lang: Lang;
  source: "paste";
  paragraphs: string[];
  estMinutes: number;
  createdAt: string;
}

export interface CustomPassageSummary {
  id: string;
  title: string;
  lang: Lang;
  source: "paste";
  paragraphCount: number;
  estMinutes: number;
  preview: string;
  createdAt: string;
}

function rowParagraphs(row: CustomPassageRow): string[] {
  return Array.isArray(row.paragraphs)
    ? row.paragraphs.filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    : [];
}

function toCustomPassage(row: CustomPassageRow): CustomPassage {
  const paragraphs = rowParagraphs(row);
  return {
    id: row.id,
    title: row.title,
    lang: row.lang,
    source: "paste",
    paragraphs,
    estMinutes: estimatePassageMinutes(paragraphs),
    createdAt: row.created_at,
  };
}

function toSummary(row: CustomPassageRow): CustomPassageSummary {
  const paragraphs = rowParagraphs(row);
  return {
    id: row.id,
    title: row.title,
    lang: row.lang,
    source: "paste",
    paragraphCount: paragraphs.length,
    estMinutes: estimatePassageMinutes(paragraphs),
    preview: paragraphs[0]?.slice(0, 140) ?? "",
    createdAt: row.created_at,
  };
}

export interface CreateCustomPassageInput {
  title: string;
  text: string;
  lang?: Lang;
}

export async function createCustomPassage(
  supabase: SupabaseClient,
  userId: string,
  input: CreateCustomPassageInput,
  now: Date = new Date()
): Promise<CustomPassage> {
  await requireProfile(supabase, userId);

  const title = input.title.replace(/\s+/g, " ").trim();
  if (!title) {
    throw new ApiError(422, "INVALID_TITLE", "Passage ka shirshak likho.");
  }
  if (title.length > CUSTOM_PASSAGE_TITLE_MAX_CHARS) {
    throw new ApiError(
      422,
      "TITLE_TOO_LONG",
      `Shirshak ${CUSTOM_PASSAGE_TITLE_MAX_CHARS} akshar se chhota rakho.`
    );
  }

  const normalizedText = normalizePassageText(input.text);
  if (normalizedText.length < CUSTOM_PASSAGE_MIN_CHARS) {
    throw new ApiError(
      422,
      "PASSAGE_TOO_SHORT",
      `Kam se kam ${CUSTOM_PASSAGE_MIN_CHARS} akshar ka text paste karo.`
    );
  }
  if (normalizedText.length > CUSTOM_PASSAGE_MAX_CHARS) {
    throw new ApiError(
      422,
      "PASSAGE_TOO_LONG",
      "Text bahut lamba hai — ek page tak (50,000 akshar) paste karo."
    );
  }

  const paragraphs = splitPassageIntoParagraphs(normalizedText);
  if (paragraphs.length === 0) {
    throw new ApiError(422, "PASSAGE_EMPTY", "Text paste karo.");
  }

  const { count, error: countError } = await supabase
    .from("custom_passages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  throwDbError(countError, "count custom passages");
  if ((count ?? 0) >= CUSTOM_PASSAGE_MAX_COUNT) {
    throw new ApiError(
      409,
      "PASSAGE_LIMIT_REACHED",
      "Apne custom passages ki limit poori ho gayi — kuch purane delete karo."
    );
  }

  const lang = input.lang ?? detectPassageLanguage(normalizedText);
  const { data, error } = await supabase
    .from("custom_passages")
    .insert({
      user_id: userId,
      title,
      lang,
      source: "paste",
      paragraphs,
      created_at: now.toISOString(),
    })
    .select("*")
    .single();
  throwDbError(error, "create custom passage");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Passage save nahi ho paya — thodi der baad try karo.");
  }
  return toCustomPassage(data as CustomPassageRow);
}

export async function listCustomPassages(
  supabase: SupabaseClient,
  userId: string
): Promise<CustomPassageSummary[]> {
  const { data, error } = await supabase
    .from("custom_passages")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(CUSTOM_PASSAGE_MAX_COUNT);
  throwDbError(error, "list custom passages");
  return ((data ?? []) as CustomPassageRow[]).map(toSummary);
}

export async function deleteCustomPassage(
  supabase: SupabaseClient,
  userId: string,
  passageId: string
): Promise<void> {
  if (!isUuid(passageId)) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Yeh custom passage nahi mila.");
  }
  const { data, error } = await supabase
    .from("custom_passages")
    .delete()
    .eq("id", passageId)
    .eq("user_id", userId)
    .select("id");
  throwDbError(error, "delete custom passage");
  if (!data || data.length === 0) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Yeh custom passage nahi mila.");
  }
}
