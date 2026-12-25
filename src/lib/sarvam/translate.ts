import "server-only";
import { SarvamError, sarvamJson } from "./client";

export const SARVAM_TRANSLATE_MODEL = "sarvam-translate:v1";
export const MAYURA_MODEL = "mayura:v1";

/** Sarvam Translate: 2,000 chars/request. Mayura: 1,000 chars/request. */
export const TRANSLATE_MAX_CHARS = 2000;
export const MAYURA_MAX_CHARS = 1000;

export interface TranslateOptions {
  sourceLanguageCode?: string;
  targetLanguageCode?: string;
  speakerGender?: "Male" | "Female";
  numeralsFormat?: "native" | "international";
}

interface TranslateInternalOptions extends TranslateOptions {
  model: string;
  maxChars: number;
}

async function callTranslate(text: string, options: TranslateInternalOptions): Promise<string> {
  const cleaned = text.trim();
  if (!cleaned) {
    throw new SarvamError("Text is required for translation", { code: "EMPTY_TEXT" });
  }
  if (cleaned.length > options.maxChars) {
    throw new SarvamError(`Text exceeds ${options.model}'s ${options.maxChars}-character limit`, {
      code: "TEXT_TOO_LONG",
    });
  }

  const body: Record<string, unknown> = {
    input: cleaned,
    source_language_code: options.sourceLanguageCode ?? "en-IN",
    target_language_code: options.targetLanguageCode ?? "hi-IN",
    model: options.model,
  };
  if (options.speakerGender) body.speaker_gender = options.speakerGender;
  if (options.numeralsFormat) body.numerals_format = options.numeralsFormat;

  const data = await sarvamJson<{ translated_text?: string }>(
    "/translate",
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: 30_000, retries: 1 }
  );

  const output = data.translated_text?.trim();
  if (!output) {
    throw new SarvamError("Translation returned empty text", { code: "EMPTY_TRANSLATION" });
  }
  return output;
}

/** Formal translation via Sarvam Translate (`sarvam-translate:v1`). */
export function translateText(text: string, options: TranslateOptions = {}): Promise<string> {
  return callTranslate(text, {
    ...options,
    model: SARVAM_TRANSLATE_MODEL,
    maxChars: TRANSLATE_MAX_CHARS,
  });
}
