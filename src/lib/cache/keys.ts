import { createHash } from "node:crypto";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

interface TranslationKeyInput {
  text: string;
  sourceLang: string;
  targetLang: string;
  modelKey: string;
}

/** Preserve the existing field order so previously cached translation rows still hit. */
export function translationCacheKey(input: TranslationKeyInput): string {
  return sha256Hex(
    JSON.stringify({
      kind: "translation",
      v: 1,
      text: input.text,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      modelKey: input.modelKey,
    })
  );
}

interface TtsKeyInput {
  text: string;
  languageCode: string;
  speaker: string;
  codec: string;
  model: string;
}

/** Preserve the existing field order so previously cached audio rows still hit. */
export function ttsCacheKey(input: TtsKeyInput): string {
  return sha256Hex(
    JSON.stringify({
      kind: "tts",
      v: 1,
      text: input.text,
      languageCode: input.languageCode,
      speaker: input.speaker,
      codec: input.codec,
      model: input.model,
    })
  );
}

interface WordExplanationKeyInput {
  word: string;
  passageId: string;
  language: string;
  model: string;
}

/** Includes the model id so changing the LLM invalidates generated explanations. */
export function wordExplanationCacheKey(input: WordExplanationKeyInput): string {
  return sha256Hex(
    JSON.stringify({
      kind: "word",
      v: 1,
      word: input.word.toLocaleLowerCase(),
      passageId: input.passageId,
      language: input.language,
      model: input.model,
    })
  );
}

interface PassageEmbeddingHashInput {
  model: string;
  text: string;
}

/** Hash of a passage's text + embedding model so stale vectors are refreshed. */
export function passageEmbeddingHash(input: PassageEmbeddingHashInput): string {
  return sha256Hex(
    JSON.stringify({
      kind: "passage-embedding",
      v: 1,
      model: input.model,
      text: input.text,
    })
  );
}
