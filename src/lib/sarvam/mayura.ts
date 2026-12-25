import "server-only";
import { MAYURA_MAX_CHARS, MAYURA_MODEL, type TranslateOptions } from "./translate";
import { SarvamError, sarvamJson } from "./client";

export type MayuraMode = "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed";
/** `native` is the API default, so it is omitted from the request body. */
export type MayuraOutputScript = "roman" | "fully-native" | "spoken-form-in-native";

export interface MayuraOptions extends TranslateOptions {
  mode?: MayuraMode;
  outputScript?: MayuraOutputScript;
}

/** Conversational translation via Mayura (`mayura:v1`, max 1,000 chars). */
export async function translateConversational(text: string, options: MayuraOptions = {}): Promise<string> {
  const cleaned = text.trim();
  if (!cleaned) {
    throw new SarvamError("Text is required for translation", { code: "EMPTY_TEXT" });
  }
  if (cleaned.length > MAYURA_MAX_CHARS) {
    throw new SarvamError(`Text exceeds Mayura's ${MAYURA_MAX_CHARS}-character limit`, {
      code: "TEXT_TOO_LONG",
    });
  }

  const body: Record<string, unknown> = {
    input: cleaned,
    source_language_code: options.sourceLanguageCode ?? "en-IN",
    target_language_code: options.targetLanguageCode ?? "hi-IN",
    model: MAYURA_MODEL,
    mode: options.mode ?? "classic-colloquial",
  };
  if (options.outputScript) body.output_script = options.outputScript;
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
