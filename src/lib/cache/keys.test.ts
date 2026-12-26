import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  passageEmbeddingHash,
  translationCacheKey,
  ttsCacheKey,
  wordExplanationCacheKey,
} from "./keys";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describe("cache keys", () => {
  it("keeps translation key field order and model scoping", () => {
    const input = {
      text: "Hello",
      sourceLang: "en-IN",
      targetLang: "hi-IN",
      modelKey: "sarvam-translate:v1",
    };
    expect(translationCacheKey(input)).toBe(
      sha256(
        JSON.stringify({
          kind: "translation",
          v: 1,
          text: "Hello",
          sourceLang: "en-IN",
          targetLang: "hi-IN",
          modelKey: "sarvam-translate:v1",
        })
      )
    );
    expect(translationCacheKey({ ...input, modelKey: "mayura:v1:modern-colloquial" })).not.toBe(
      translationCacheKey(input)
    );
  });

  it("keeps TTS key field order and model scoping", () => {
    const input = {
      text: "नमस्ते",
      languageCode: "hi-IN",
      speaker: "anushka",
      codec: "wav",
      model: "bulbul:v4-flash",
    };
    expect(ttsCacheKey(input)).toBe(
      sha256(
        JSON.stringify({
          kind: "tts",
          v: 1,
          text: "नमस्ते",
          languageCode: "hi-IN",
          speaker: "anushka",
          codec: "wav",
          model: "bulbul:v4-flash",
        })
      )
    );
    expect(ttsCacheKey({ ...input, text: "अलविदा" })).not.toBe(ttsCacheKey(input));
  });

  it("includes model in word explanation keys and normalizes case", () => {
    const base = {
      word: "Resilience",
      passageId: "p1",
      language: "en",
      model: "sarvam-105b-conversations",
    };
    const key = wordExplanationCacheKey(base);
    expect(key).toBe(wordExplanationCacheKey({ ...base, word: "resilience" }));
    expect(key).not.toBe(
      wordExplanationCacheKey({ ...base, model: "sarvam-105b-conversations-v2" })
    );
    expect(key).not.toBe(wordExplanationCacheKey({ ...base, passageId: "p2" }));
    expect(key).not.toBe(wordExplanationCacheKey({ ...base, language: "hi" }));
  });

  it("scopes passage embedding hashes by model and text", () => {
    const base = { model: "embeddinggemma-2", text: "title: T | text: One story" };
    expect(passageEmbeddingHash(base)).toBe(passageEmbeddingHash({ ...base }));
    expect(passageEmbeddingHash(base)).not.toBe(
      passageEmbeddingHash({ ...base, model: "embeddinggemma-3" })
    );
    expect(passageEmbeddingHash(base)).not.toBe(
      passageEmbeddingHash({ ...base, text: "title: T | text: Another story" })
    );
  });
});
