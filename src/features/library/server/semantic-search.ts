import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PASSAGES, type Lang, type Passage } from "@/content/passages";
import { passageEmbeddingHash } from "@/lib/cache/keys";
import { getSarvamEnv } from "@/lib/env";
import { cosineSimilarity, EMBEDDING_DIMENSIONS, embedTexts } from "@/lib/sarvam/embeddings";
import { throwDbError } from "@/lib/supabase/errors";
import type { PassageEmbeddingRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";

export interface PassageSearchResult {
  id: string;
  title: string;
  lang: Lang;
  bookId: string;
  estMinutes: number;
  preview: string;
  score: number;
}

export interface PassageSearchResponse {
  query: string;
  model: string;
  results: PassageSearchResult[];
}

export interface SearchPassagesInput {
  query: string;
  lang?: Lang;
  limit?: number;
}

function documentInput(passage: Passage): string {
  return `title: ${passage.title} | text: ${passage.paragraphs.join("\n\n")}`;
}

function queryInput(query: string): string {
  return `task: search result | query: ${query}`;
}

function parseEmbedding(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== EMBEDDING_DIMENSIONS) return null;
  if (!value.every((item): item is number => typeof item === "number" && Number.isFinite(item))) {
    return null;
  }
  return value;
}

export async function searchPassagesByMeaning(
  supabase: SupabaseClient,
  userId: string,
  input: SearchPassagesInput,
  now: Date = new Date()
): Promise<PassageSearchResponse> {
  const query = input.query.trim();
  const limit = input.limit ?? 3;
  const candidates = input.lang ? PASSAGES.filter((passage) => passage.lang === input.lang) : PASSAGES;
  const model = getSarvamEnv().SARVAM_EMBEDDING_MODEL;

  if (candidates.length === 0) {
    return { query, model, results: [] };
  }

  const hashes = new Map(
    candidates.map((passage) => [
      passage.id,
      passageEmbeddingHash({ model, text: documentInput(passage) }),
    ])
  );

  const { data: cachedData, error: cacheError } = await supabase
    .from("passage_embeddings")
    .select("*")
    .eq("model", model)
    .in(
      "passage_id",
      candidates.map((passage) => passage.id)
    );
  throwDbError(cacheError, "load passage embeddings");

  const cachedById = new Map<string, number[]>();
  for (const raw of (cachedData ?? []) as PassageEmbeddingRow[]) {
    if (raw.content_hash !== hashes.get(raw.passage_id)) continue;
    const vector = parseEmbedding(raw.embedding);
    if (vector) cachedById.set(raw.passage_id, vector);
  }

  const missing = candidates.filter((passage) => !cachedById.has(passage.id));
  await consumeAiQuota(supabase, userId, "embed", { now });

  const inputs = [...missing.map(documentInput), queryInput(query)];
  const embedded = await embedTexts(inputs);
  const missingVectors = embedded.vectors.slice(0, missing.length);
  const queryVector = embedded.vectors[embedded.vectors.length - 1];

  if (missing.length > 0) {
    const rows = missing.map((passage, index) => ({
      passage_id: passage.id,
      model,
      content_hash: hashes.get(passage.id),
      embedding: missingVectors[index],
      created_at: now.toISOString(),
    }));
    const { error: saveError } = await supabase
      .from("passage_embeddings")
      .upsert(rows, { onConflict: "passage_id,model" });
    if (saveError) {
      // Cache write failure should not hide real search results just computed.
      console.error("[embeddings] save passage embeddings failed:", saveError.message);
    }
    // Always include freshly computed vectors in this response, even if the
    // best-effort cache write failed.
    missing.forEach((passage, index) => cachedById.set(passage.id, missingVectors[index]));
  }

  const ranked = candidates
    .map((passage) => {
      const vector = cachedById.get(passage.id);
      if (!vector) return null;
      const score = cosineSimilarity(queryVector, vector);
      return {
        id: passage.id,
        title: passage.title,
        lang: passage.lang,
        bookId: passage.bookId,
        estMinutes: passage.estMinutes,
        preview: passage.paragraphs[0]?.slice(0, 160) ?? "",
        score,
      } satisfies PassageSearchResult;
    })
    .filter((result): result is PassageSearchResult => result !== null)
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .slice(0, limit);

  return { query, model, results: ranked };
}
