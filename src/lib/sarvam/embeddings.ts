import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { SarvamError, sarvamJson } from "./client";

export const EMBEDDINGS_PATH = "/v2/embeddings";
export const EMBEDDING_DIMENSIONS = 768;

export interface EmbeddingResult {
  vectors: number[][];
  model: string;
  promptTokens: number | null;
}

/** Cosine similarity for two embedding vectors (unit-length vectors still work if normalized differently). */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    throw new Error("Embedding vectors must be non-empty and the same length");
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Sarvam EmbeddingGemma 2 (`POST /v2/embeddings`, OpenAI-compatible).
 * The API does not add task prefixes; callers should prefix queries/documents explicitly.
 */
export async function embedTexts(inputs: string[]): Promise<EmbeddingResult> {
  const cleaned = inputs.map((text) => text.trim());
  if (cleaned.length === 0) {
    throw new SarvamError("At least one text is required for embeddings", { code: "EMPTY_INPUT" });
  }
  if (cleaned.some((text) => text.length === 0)) {
    throw new SarvamError("Embedding input cannot contain empty strings", { code: "EMPTY_INPUT" });
  }

  const env = getSarvamEnv();
  const data = await sarvamJson<{
    model?: unknown;
    data?: { index?: unknown; embedding?: unknown }[];
    usage?: { prompt_tokens?: unknown };
  }>(
    EMBEDDINGS_PATH,
    {
      method: "POST",
      body: JSON.stringify({
        model: env.SARVAM_EMBEDDING_MODEL,
        input: cleaned,
      }),
    },
    { timeoutMs: 30_000, retries: 1 }
  );

  if (!Array.isArray(data.data) || data.data.length !== cleaned.length) {
    throw new SarvamError("Embeddings response has an unexpected item count", {
      kind: "invalid_response",
      code: "BAD_EMBEDDING_RESPONSE",
    });
  }

  const ordered = [...data.data].sort((left, right) => {
    const leftIndex = typeof left.index === "number" ? left.index : 0;
    const rightIndex = typeof right.index === "number" ? right.index : 0;
    return leftIndex - rightIndex;
  });

  const vectors = ordered.map((item) => {
    if (!Array.isArray(item.embedding)) {
      throw new SarvamError("Embeddings response has a non-array vector", {
        kind: "invalid_response",
        code: "BAD_EMBEDDING_RESPONSE",
      });
    }
    const vector = item.embedding;
    if (
      vector.length !== EMBEDDING_DIMENSIONS ||
      !vector.every((value): value is number => typeof value === "number" && Number.isFinite(value))
    ) {
      throw new SarvamError(
        `Embeddings response must contain ${EMBEDDING_DIMENSIONS} finite numbers per vector`,
        { kind: "invalid_response", code: "BAD_EMBEDDING_RESPONSE" }
      );
    }
    return vector;
  });

  return {
    vectors,
    model: typeof data.model === "string" ? data.model : env.SARVAM_EMBEDDING_MODEL,
    promptTokens:
      typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null,
  };
}
