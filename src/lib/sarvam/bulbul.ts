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

const WAV_DATA_MARKER = Buffer.from("data", "ascii");
const WAV_RIFF_HEADER = Buffer.from("RIFF", "ascii");
const WAV_WAVE_HEADER = Buffer.from("WAVE", "ascii");

function wavDataOffset(chunk: Buffer): number {
  const markerPos = chunk.indexOf(WAV_DATA_MARKER, 12);
  return markerPos === -1 ? -1 : markerPos + WAV_DATA_MARKER.length + 4;
}

/**
 * Bulbul returns one WAV file per `audios[]` entry, each with its own RIFF
 * header. Concatenate only the PCM payloads and recompute both chunk sizes.
 */
export function mergeWavBase64Chunks(chunks: readonly string[]): string {
  if (chunks.length === 0) return "";
  if (chunks.length === 1) return chunks[0];

  const buffers = chunks.map((chunk) => Buffer.from(chunk, "base64"));
  const first = buffers[0];
  if (
    first.length < 12 ||
    !first.subarray(0, 4).equals(WAV_RIFF_HEADER) ||
    !first.subarray(8, 12).equals(WAV_WAVE_HEADER)
  ) {
    // Not a RIFF/WAV payload: decode and concatenate raw bytes safely.
    return Buffer.concat(buffers).toString("base64");
  }

  const segments: Buffer[] = [first];
  for (let index = 1; index < buffers.length; index++) {
    const chunk = buffers[index];
    const dataStart = wavDataOffset(chunk);
    if (
      chunk.length < 12 ||
      dataStart === -1 ||
      !chunk.subarray(0, 4).equals(WAV_RIFF_HEADER) ||
      !chunk.subarray(8, 12).equals(WAV_WAVE_HEADER)
    ) {
      segments.push(chunk);
      continue;
    }
    segments.push(chunk.subarray(dataStart));
  }

  const combined = Buffer.concat(segments);
  if (combined.length >= 8) {
    combined.writeUInt32LE(combined.length - 8, 4);
  }
  const firstDataStart = wavDataOffset(combined);
  const firstDataMarker = firstDataStart === -1 ? -1 : firstDataStart - 8;
  if (firstDataMarker !== -1 && combined.length >= firstDataMarker + 8) {
    combined.writeUInt32LE(combined.length - firstDataMarker - 8, firstDataMarker + 4);
  }
  return combined.toString("base64");
}

function decodeAudioChunks(chunks: readonly string[]): string {
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, "base64"))).toString("base64");
}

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

  const chunks = (data.audios ?? []).filter((chunk) => typeof chunk === "string" && chunk.length > 0);
  if (chunks.length === 0) {
    throw new SarvamError("Bulbul returned no audio", { code: "EMPTY_AUDIO" });
  }
  const audioBase64 = codec === "wav" ? mergeWavBase64Chunks(chunks) : decodeAudioChunks(chunks);
  if (!audioBase64) {
    throw new SarvamError("Bulbul returned no audio", { code: "EMPTY_AUDIO" });
  }

  return { audioBase64, mime: MIME_BY_CODEC[codec], codec };
}
