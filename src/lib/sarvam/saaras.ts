import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { SarvamError, sarvamRequest } from "./client";

export const SAARAS_REST_MAX_SECONDS = 30;
export const SPEECH_TO_TEXT_PATH = "/speech-to-text";

export type SaarasMode = "transcribe" | "translate" | "verbatim" | "translit" | "codemix";

export interface TranscriptionWord {
  word: string;
  start?: number;
  end?: number;
}

export interface TranscriptionResult {
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  words: TranscriptionWord[];
}

export interface TranscribeOptions {
  fileName?: string;
  languageCode?: string;
  mode?: SaarasMode;
}

/**
 * Saaras v4 speech-to-text (REST, <= 30 second clip).
 * Multipart form-data: file, model, mode, optional language_code.
 */
export async function transcribeAudio(audio: Blob, options: TranscribeOptions = {}): Promise<TranscriptionResult> {
  const env = getSarvamEnv();
  if (audio.size === 0) {
    throw new SarvamError("Audio clip is empty", { code: "EMPTY_AUDIO" });
  }

  const form = new FormData();
  form.append("file", audio, options.fileName ?? "recording.wav");
  form.append("model", env.SARVAM_STT_MODEL);
  form.append("mode", options.mode ?? "transcribe");
  if (options.languageCode) form.append("language_code", options.languageCode);

  const res = await sarvamRequest(
    SPEECH_TO_TEXT_PATH,
    { method: "POST", body: form },
    { timeoutMs: 60_000, retries: 1 }
  );

  let data: {
    transcript?: unknown;
    language_code?: unknown;
    language_probability?: unknown;
    words?: unknown;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch (error) {
    throw new SarvamError("Saaras returned a non-JSON response", { cause: error });
  }

  if (typeof data.transcript !== "string" || !data.transcript.trim()) {
    throw new SarvamError("Saaras returned an empty transcript", { code: "EMPTY_TRANSCRIPT" });
  }

  const words: TranscriptionWord[] = Array.isArray(data.words)
    ? data.words
        .filter((w): w is Record<string, unknown> => typeof w === "object" && w !== null)
        .map((w) => ({
          word: typeof w.word === "string" ? w.word : "",
          start: typeof w.start === "number" ? w.start : undefined,
          end: typeof w.end === "number" ? w.end : undefined,
        }))
        .filter((w) => w.word.length > 0)
    : [];

  return {
    transcript: data.transcript.trim(),
    languageCode: typeof data.language_code === "string" ? data.language_code : null,
    languageProbability:
      typeof data.language_probability === "number" ? data.language_probability : null,
    words,
  };
}
