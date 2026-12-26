import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { SarvamError, sarvamRequest } from "./client";

export const DICTATE_PATH = "/v2/dictate";

export type DictateMode = "transcribe" | "verbatim" | "translit" | "codemix";
export type DictateStylePreset = "none" | "light" | "clean";

export interface DictateClipOptions {
  fileName?: string;
  languageCode?: string;
  mode?: DictateMode;
  stylePreset?: DictateStylePreset;
  model?: string;
}

export interface DictateResult {
  /** Finished text ready to show or submit. */
  text: string;
  /** Raw speech-recognition transcript. */
  transcript: string;
  languageCode: string | null;
  /** Non-null when the finishing step was skipped and `text` is the raw transcript. */
  degraded: string | null;
  model: string | null;
}

/**
 * Sarvam Dictate clip (`POST /v2/dictate`, <= 30s audio).
 * Turns speech into finished text with punctuation, no fillers and optional Hinglish/script rules.
 */
export async function dictateClip(
  audio: Blob,
  options: DictateClipOptions = {}
): Promise<DictateResult> {
  const env = getSarvamEnv();
  if (audio.size === 0) {
    throw new SarvamError("Audio clip is empty", { code: "EMPTY_AUDIO" });
  }

  const form = new FormData();
  form.append("file", audio, options.fileName ?? "recording.wav");
  form.append("model", options.model ?? env.SARVAM_DICTATE_MODEL);
  if (options.languageCode) form.append("language_code", options.languageCode);
  if (options.mode) form.append("mode", options.mode);
  if (options.stylePreset) {
    form.append("style", JSON.stringify({ preset: options.stylePreset }));
  }

  const res = await sarvamRequest(
    DICTATE_PATH,
    { method: "POST", body: form },
    { timeoutMs: 60_000, retries: 0 }
  );

  let data: {
    text?: unknown;
    transcript?: unknown;
    language_code?: unknown;
    degraded?: unknown;
    model?: unknown;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch (error) {
    throw new SarvamError("Dictate returned a non-JSON response", {
      kind: "invalid_response",
      cause: error,
    });
  }

  const text = typeof data.text === "string" ? data.text.trim() : "";
  if (!text) {
    throw new SarvamError("Dictate returned empty text", { code: "EMPTY_TRANSCRIPT" });
  }

  return {
    text,
    transcript:
      typeof data.transcript === "string" ? data.transcript.trim() : text,
    languageCode: typeof data.language_code === "string" ? data.language_code : null,
    degraded: typeof data.degraded === "string" ? data.degraded : null,
    model: typeof data.model === "string" ? data.model : null,
  };
}
