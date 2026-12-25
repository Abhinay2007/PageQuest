import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { getSarvamEnv } from "@/lib/env";
import { BULBUL_MAX_CHARS, BULBUL_MODEL, synthesizeSpeech } from "@/lib/sarvam/bulbul";
import {
  MAYURA_MAX_CHARS,
  MAYURA_MODEL,
  SARVAM_TRANSLATE_MODEL,
  TRANSLATE_MAX_CHARS,
  translateText,
} from "@/lib/sarvam/translate";
import { translateConversational } from "@/lib/sarvam/mayura";
import { throwDbError } from "@/lib/supabase/errors";
import type { AudioCacheRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { resolvePassageForUser } from "@/features/reading/server/passages";

export type ListenStyle = "formal" | "conversational";

const AUDIO_BUCKET = "audio-cache";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Split text into translation chunks no longer than `maxChars`, preferring sentence boundaries. */
function splitIntoChunks(text: string, maxChars: number): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= maxChars) return [normalized];

  const sentences = normalized
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushWords = (sentence: string) => {
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      if (word.length > maxChars) {
        throw new ApiError(422, "TEXT_TOO_LONG", "Text bahut lamba hai — ise chhote hisson me baanto.");
      }
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars) {
        if (current) chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    }
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushWords(sentence);
      continue;
    }
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > maxChars) {
      if (current) chunks.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);

  return chunks;
}

interface TranslationResult {
  text: string;
  hash: string;
  cached: boolean;
}

async function getOrCreateTranslation(
  supabase: SupabaseClient,
  userId: string,
  input: { text: string; sourceLang: string; targetLang: string; style: ListenStyle },
  now: Date
): Promise<TranslationResult> {
  const modelKey =
    input.style === "conversational"
      ? `${MAYURA_MODEL}:modern-colloquial`
      : SARVAM_TRANSLATE_MODEL;
  const hash = sha256Hex(
    JSON.stringify({
      kind: "translation",
      v: 1,
      text: input.text,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      modelKey,
    })
  );

  const { data: cachedData, error: cachedError } = await supabase
    .from("translation_cache")
    .select("translated_text")
    .eq("hash", hash)
    .maybeSingle();
  throwDbError(cachedError, "load translation cache");
  if (cachedData?.translated_text) {
    return { text: cachedData.translated_text as string, hash, cached: true };
  }

  const maxChars = input.style === "conversational" ? MAYURA_MAX_CHARS : TRANSLATE_MAX_CHARS;
  const chunks = splitIntoChunks(input.text, maxChars);
  await consumeAiQuota(supabase, userId, "translate", { amount: chunks.length, now });

  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    const translated =
      input.style === "conversational"
        ? await translateConversational(chunk, {
            sourceLanguageCode: input.sourceLang,
            targetLanguageCode: input.targetLang,
            mode: "modern-colloquial",
          })
        : await translateText(chunk, {
            sourceLanguageCode: input.sourceLang,
            targetLanguageCode: input.targetLang,
          });
    translatedChunks.push(translated);
  }
  const translatedText = translatedChunks.join(" ").trim();
  if (!translatedText) {
    throw new ApiError(502, "TRANSLATION_FAILED", "Translation abhi nahi ho paya.");
  }

  const { error: saveError } = await supabase.from("translation_cache").upsert(
    {
      hash,
      source_lang: input.sourceLang,
      target_lang: input.targetLang,
      model: modelKey,
      translated_text: translatedText,
    },
    { onConflict: "hash" }
  );
  throwDbError(saveError, "save translation cache");

  return { text: translatedText, hash, cached: false };
}

export interface SpeechResult {
  hash: string;
  url: string;
  mime: string;
  charCount: number;
  cached: boolean;
}

async function getOrCreateSpeech(
  supabase: SupabaseClient,
  userId: string,
  input: { text: string; languageCode: string },
  now: Date
): Promise<SpeechResult> {
  const text = input.text.trim();
  if (!text) {
    throw new ApiError(422, "EMPTY_TEXT", "Narration ke liye text zaroori hai.");
  }
  if (text.length > BULBUL_MAX_CHARS) {
    throw new ApiError(422, "TEXT_TOO_LONG", "Yeh paragraph narration ke liye bahut lamba hai.");
  }

  const env = getSarvamEnv();
  const speaker = env.SARVAM_TTS_SPEAKER;
  const codec = "wav" as const;
  const hash = sha256Hex(
    JSON.stringify({
      kind: "tts",
      v: 1,
      text,
      languageCode: input.languageCode,
      speaker,
      codec,
      model: BULBUL_MODEL,
    })
  );
  const path = `tts/${hash}.${codec}`;

  const createSignedUrl = async (): Promise<string | null> => {
    const { data, error } = await supabase.storage
      .from(AUDIO_BUCKET)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  };

  const { data: cachedData, error: cachedError } = await supabase
    .from("audio_cache")
    .select("*")
    .eq("hash", hash)
    .maybeSingle();
  throwDbError(cachedError, "load audio cache");
  if (cachedData) {
    const row = cachedData as AudioCacheRow;
    const url = await createSignedUrl();
    if (url) {
      return { hash, url, mime: row.mime, charCount: row.char_count, cached: true };
    }
  }

  await consumeAiQuota(supabase, userId, "tts", { now });
  const speech = await synthesizeSpeech(text, {
    languageCode: input.languageCode,
    outputAudioCodec: codec,
  });
  const buffer = Buffer.from(speech.audioBase64, "base64");

  const { error: uploadError } = await supabase.storage
    .from(AUDIO_BUCKET)
    .upload(path, buffer, { contentType: speech.mime, upsert: true });
  if (uploadError) {
    console.error("[storage] upload audio:", uploadError.message);
    throw new ApiError(500, "STORAGE_ERROR", "Audio save nahi ho paya — thodi der baad try karo.");
  }

  const { error: saveError } = await supabase.from("audio_cache").upsert(
    {
      hash,
      bucket: AUDIO_BUCKET,
      path,
      mime: speech.mime,
      model: BULBUL_MODEL,
      speaker,
      language_code: input.languageCode,
      char_count: text.length,
    },
    { onConflict: "hash" }
  );
  throwDbError(saveError, "save audio cache");

  const url = await createSignedUrl();
  if (!url) {
    throw new ApiError(500, "STORAGE_ERROR", "Audio link nahi ban paya.");
  }
  return { hash, url, mime: speech.mime, charCount: text.length, cached: false };
}

export interface NarrateParagraphInput {
  passageId: string;
  paragraphIndex: number;
  style?: ListenStyle;
}

export async function narrateParagraph(
  supabase: SupabaseClient,
  userId: string,
  input: NarrateParagraphInput,
  now: Date = new Date()
) {
  const passage = await resolvePassageForUser(supabase, userId, input.passageId);
  const paragraph = passage.paragraphs[input.paragraphIndex];
  if (!paragraph) {
    throw new ApiError(404, "PARAGRAPH_NOT_FOUND", "Yeh paragraph nahi mila.");
  }

  if (passage.lang === "hi") {
    const audio = await getOrCreateSpeech(
      supabase,
      userId,
      { text: paragraph, languageCode: "hi-IN" },
      now
    );
    return {
      passageId: passage.id,
      paragraphIndex: input.paragraphIndex,
      language: passage.lang,
      style: null as ListenStyle | null,
      originalText: paragraph,
      spokenText: paragraph,
      translated: false,
      translationHash: null as string | null,
      translationCached: null as boolean | null,
      audio,
    };
  }

  const style: ListenStyle = input.style ?? "formal";
  const translation = await getOrCreateTranslation(
    supabase,
    userId,
    { text: paragraph, sourceLang: "en-IN", targetLang: "hi-IN", style },
    now
  );
  const audio = await getOrCreateSpeech(
    supabase,
    userId,
    { text: translation.text, languageCode: "hi-IN" },
    now
  );

  return {
    passageId: passage.id,
    paragraphIndex: input.paragraphIndex,
    language: passage.lang,
    style,
    originalText: paragraph,
    spokenText: translation.text,
    translated: true,
    translationHash: translation.hash,
    translationCached: translation.cached,
    audio,
  };
}

export async function speakText(
  supabase: SupabaseClient,
  userId: string,
  input: { text: string; languageCode?: string },
  now: Date = new Date()
) {
  const text = input.text.trim();
  if (text.length > 200) {
    throw new ApiError(422, "TEXT_TOO_LONG", "Sirf chhote shabd ya vakya suna sakte hain.");
  }
  const languageCode = input.languageCode ?? "hi-IN";
  const audio = await getOrCreateSpeech(supabase, userId, { text, languageCode }, now);
  return { text, languageCode, audio };
}
