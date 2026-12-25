import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { SarvamError, sarvamJson } from "./client";

/** Verified from Sarvam docs (Dec 25, 2026): Bulbul v4 Flash REST limit. */
export const BULBUL_MAX_CHARS = 2500;
export const BULBUL_MODEL = "bulbul:v4-flash";

export type AudioCodec = "wav" | "mp3" | "aac" | "flac" | "opus" | "linear16" | "mulaw" | "alaw";

export interface SpeechOptions {
  languageCode?: string;
  speaker?: string;
  pace?: number;
  pitch?: number;
  loudness?: number;
  temperature?: number;
  outputAudioCodec?: AudioCodec;
  speechSampleRate?: number;
}

export interface SpeechResult {
  audioBase64: string;
  mime: string;
  codec: AudioCodec;
}

const MIME_BY_CODEC: Record<AudioCodec, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  flac: "audio/flac",
  opus: "audio/ogg",
  linear16: "audio/wav",
  mulaw: "audio/wav",
  alaw: "audio/wav",
};

/**
 * Bulbul v4 Flash text-to-speech.
 * Callers must chunk to <= 2,500 characters (curated passages are spoken one paragraph at a time).
 */
export async function synthesizeSpeech(text: string, options: SpeechOptions = {}): Promise<SpeechResult> {
  const env = getSarvamEnv();
  const cleaned = text.trim();
  if (!cleaned) {
    throw new SarvamError("Text is required for speech synthesis", { code: "EMPTY_TEXT" });
  }
  if (cleaned.length > BULBUL_MAX_CHARS) {
    throw new SarvamError(`Text exceeds Bulbul's ${BULBUL_MAX_CHARS}-character limit`, {
      code: "TEXT_TOO_LONG",
    });
  }

  const codec = options.outputAudioCodec ?? "wav";
  const body: Record<string, unknown> = {
    text: cleaned,
    language_code: options.languageCode ?? "hi-IN",
    model: BULBUL_MODEL,
    speaker: options.speaker ?? env.SARVAM_TTS_SPEAKER,
    output_audio_codec: codec,
  };
  if (options.pace !== undefined) body.pace = options.pace;
  if (options.pitch !== undefined) body.pitch = options.pitch;
  if (options.loudness !== undefined) body.loudness = options.loudness;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (options.speechSampleRate !== undefined) body.speech_sample_rate = options.speechSampleRate;

  const data = await sarvamJson<{ audios?: string[] }>(
    "/text-to-speech",
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: 45_000, retries: 1 }
  );

  const audioBase64 = (data.audios ?? []).join("");
  if (!audioBase64) {
    throw new SarvamError("Bulbul returned no audio", { code: "EMPTY_AUDIO" });
  }

  return { audioBase64, mime: MIME_BY_CODEC[codec], codec };
}
