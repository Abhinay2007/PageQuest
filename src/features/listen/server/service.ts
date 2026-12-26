import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_LANG,
  langToSarvamCode,
  languageSpeaker,
  sarvamCodeToLang,
  type Lang,
} from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { translationCacheKey, ttsCacheKey } from "@/lib/cache/keys";
import { singleflight } from "@/lib/cache/singleflight";
import { BULBUL_MAX_CHARS, BULBUL_MODEL, synthesizeSpeech } from "@/lib/sarvam/bulbul";
import { MAYURA_MAX_CHARS, MAYURA_MODEL } from "@/lib/sarvam/translate";
import { translateConversational } from "@/lib/sarvam/mayura";
import { throwDbError } from "@/lib/supabase/errors";
import type { AudioCacheRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { resolvePassageForUser } from "@/features/reading/server/passages";

export type ListenStyle = "formal" | "conversational";

const AUDIO_BUCKET = "audio-cache";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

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

async function lookupTranslation(supabase: SupabaseClient, hash: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("translation_cache")
    .select("translated_text")
    .eq("hash", hash)
    .maybeSingle();
  throwDbError(error, "load translation cache");
  return data?.translated_text ? (data.translated_text as string) : null;
}

async function getOrCreateTranslation(
  supabase: SupabaseClient,
  userId: string,
  input: { text: string; sourceLang: string; targetLang: string; style: ListenStyle },
  now: Date
): Promise<TranslationResult> {
  const mode = input.style === "conversational" ? "modern-colloquial" : "formal";
  const modelKey = `${MAYURA_MODEL}:${mode}`;
  const hash = translationCacheKey({
    text: input.text,
    sourceLang: input.sourceLang,
    targetLang: input.targetLang,
    modelKey,
  });

  const cachedText = await lookupTranslation(supabase, hash);
  if (cachedText) {
    return { text: cachedText, hash, cached: true };
  }

  const chunks = splitIntoChunks(input.text, MAYURA_MAX_CHARS);

  const result = await singleflight(`translation:${hash}`, async () => {
    const repeatedCached = await lookupTranslation(supabase, hash);
    if (repeatedCached) {
      return { text: repeatedCached, cached: true };
    }

    await consumeAiQuota(supabase, userId, "translate", { amount: chunks.length, now });
    // Mayura handles Indic→Indic and English↔Indian languages cleanly for
    // every supported language (sarvam-translate:v1 proved unreliable live).
    const translatedChunks = await Promise.all(
      chunks.map((chunk) =>
        translateConversational(chunk, {
          sourceLanguageCode: input.sourceLang,
          targetLanguageCode: input.targetLang,
          mode,
        })
      )
    );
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

    return { text: translatedText, cached: false };
  });

  return { text: result.text, hash, cached: result.cached };
}

export interface SpeechResult {
  hash: string;
  url: string;
  mime: string;
  charCount: number;
  cached: boolean;
}

async function lookupAudioCache(
  supabase: SupabaseClient,
  hash: string
): Promise<AudioCacheRow | null> {
  const { data, error } = await supabase
    .from("audio_cache")
    .select("*")
    .eq("hash", hash)
    .maybeSingle();
  throwDbError(error, "load audio cache");
  return (data as AudioCacheRow | null) ?? null;
}

/**
 * `SARVAM_TTS_SPEAKER` only overrides the Hindi voice (kept for backwards
 * compatibility). Other languages always use their verified Bulbul speaker so
 * a Hindi persona is never applied to another language.
 */
function speakerForLanguage(lang: Lang): string {
  if (lang === DEFAULT_LANG) {
    // Read the optional override without requiring the API key so cached audio
    // still resolves when SARVAM_API_KEY is missing.
    return process.env.SARVAM_TTS_SPEAKER?.trim() || languageSpeaker(lang);
  }
  return languageSpeaker(lang);
}

async function getOrCreateSpeech(
  supabase: SupabaseClient,
  userId: string,
  input: { text: string; lang: Lang },
  now: Date
): Promise<SpeechResult> {
  const text = input.text.trim();
  if (!text) {
    throw new ApiError(422, "EMPTY_TEXT", "Narration ke liye text zaroori hai.");
  }
  if (text.length > BULBUL_MAX_CHARS) {
    throw new ApiError(422, "TEXT_TOO_LONG", "Yeh paragraph narration ke liye bahut lamba hai.");
  }

  const languageCode = langToSarvamCode(input.lang);
  const speaker = speakerForLanguage(input.lang);
  const codec = "wav" as const;
  const hash = ttsCacheKey({
    text,
    languageCode,
    speaker,
    codec,
    model: BULBUL_MODEL,
  });
  const path = `tts/${hash}.${codec}`;

  const createSignedUrl = async (): Promise<string | null> => {
    const { data, error } = await supabase.storage
      .from(AUDIO_BUCKET)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  };

  const cachedRow = await lookupAudioCache(supabase, hash);
  if (cachedRow) {
    const url = await createSignedUrl();
    if (url) {
      return { hash, url, mime: cachedRow.mime, charCount: cachedRow.char_count, cached: true };
    }
  }

  const generated = await singleflight(`tts:${hash}`, async () => {
    const repeatedRow = await lookupAudioCache(supabase, hash);
    if (repeatedRow) {
      const url = await createSignedUrl();
      if (url) {
        return { url, mime: repeatedRow.mime, charCount: repeatedRow.char_count, cached: true };
      }
    }

    await consumeAiQuota(supabase, userId, "tts", { now });
    const speech = await synthesizeSpeech(text, {
      languageCode,
      speaker,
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
        language_code: languageCode,
        char_count: text.length,
      },
      { onConflict: "hash" }
    );
    throwDbError(saveError, "save audio cache");

    const url = await createSignedUrl();
    if (!url) {
      throw new ApiError(500, "STORAGE_ERROR", "Audio link nahi ban paya.");
    }
    return { url, mime: speech.mime, charCount: text.length, cached: false };
  });

  return { hash, ...generated };
}

export interface NarrateParagraphInput {
  passageId: string;
  paragraphIndex: number;
  style?: ListenStyle;
  /** Optional narration language override; defaults to natural language choice. */
  targetLang?: Lang;
}

/**
 * Default narration language: Hindi passages stay Hindi, English passages
 * keep their existing English→Hindi narration, and every other language is
 * narrated in its own language unless the caller asks for another target.
 */
function defaultNarrationLanguage(sourceLang: Lang): Lang {
  if (sourceLang === "en") return "hi";
  return sourceLang;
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

  const sourceLang = passage.lang;
  const targetLang = input.targetLang ?? defaultNarrationLanguage(sourceLang);

  if (targetLang === sourceLang) {
    const audio = await getOrCreateSpeech(
      supabase,
      userId,
      { text: paragraph, lang: sourceLang },
      now
    );
    return {
      passageId: passage.id,
      paragraphIndex: input.paragraphIndex,
      language: passage.lang,
      targetLang,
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
    {
      text: paragraph,
      sourceLang: langToSarvamCode(sourceLang),
      targetLang: langToSarvamCode(targetLang),
      style,
    },
    now
  );
  const audio = await getOrCreateSpeech(
    supabase,
    userId,
    { text: translation.text, lang: targetLang },
    now
  );

  return {
    passageId: passage.id,
    paragraphIndex: input.paragraphIndex,
    language: passage.lang,
    targetLang,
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
  const lang = input.languageCode ? sarvamCodeToLang(input.languageCode) : DEFAULT_LANG;
  if (!lang) {
    throw new ApiError(422, "INVALID_LANGUAGE", "Yeh bhasha supported nahi hai.");
  }
  const languageCode = langToSarvamCode(lang);
  const audio = await getOrCreateSpeech(supabase, userId, { text, lang }, now);
  return { text, languageCode, audio };
}
