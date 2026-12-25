import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { passageById, type Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { CustomPassageRow } from "@/types/database";
import { estimatePassageMinutes } from "@/features/library/passage-text";

export interface ResolvedPassage {
  id: string;
  title: string;
  lang: Lang;
  paragraphs: string[];
  bookId?: string;
  estMinutes: number;
  source: "curated" | "custom";
}

function toCustomPassage(row: CustomPassageRow): ResolvedPassage {
  const paragraphs = Array.isArray(row.paragraphs)
    ? row.paragraphs.filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    : [];
  if (paragraphs.length === 0) {
    throw new ApiError(422, "PASSAGE_EMPTY", "Is passage me koi text nahi hai.");
  }
  return {
    id: row.id,
    title: row.title,
    lang: row.lang,
    paragraphs,
    estMinutes: estimatePassageMinutes(paragraphs),
    source: "custom",
  };
}

function toCuratedPassage(curated: NonNullable<ReturnType<typeof passageById>>): ResolvedPassage {
  return {
    id: curated.id,
    title: curated.title,
    lang: curated.lang,
    paragraphs: curated.paragraphs,
    bookId: curated.bookId,
    estMinutes: curated.estMinutes,
    source: "curated",
  };
}

export async function resolvePassageForUser(
  supabase: SupabaseClient,
  userId: string,
  passageId: string
): Promise<ResolvedPassage> {
  const curated = passageById(passageId);
  if (curated) return toCuratedPassage(curated);
  if (!isUuid(passageId)) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Yeh passage nahi mila.");
  }

  const { data, error } = await supabase
    .from("custom_passages")
    .select("*")
    .eq("id", passageId)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(error, "load custom passage");
  if (!data) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Yeh passage nahi mila.");
  }
  return toCustomPassage(data as CustomPassageRow);
}

/**
 * Resolve a passage referenced by a valid challenge even if it is the creator's
 * custom passage (a shared challenge grants the invitee access to its text).
 */
export async function resolvePassageForChallenge(
  supabase: SupabaseClient,
  passageId: string
): Promise<ResolvedPassage> {
  const curated = passageById(passageId);
  if (curated) return toCuratedPassage(curated);
  if (!isUuid(passageId)) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Challenge ka passage nahi mila.");
  }

  const { data, error } = await supabase
    .from("custom_passages")
    .select("*")
    .eq("id", passageId)
    .maybeSingle();
  throwDbError(error, "load challenge custom passage");
  if (!data) {
    throw new ApiError(404, "PASSAGE_NOT_FOUND", "Challenge ka passage nahi mila.");
  }
  return toCustomPassage(data as CustomPassageRow);
}
