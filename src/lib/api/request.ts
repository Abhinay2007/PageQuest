import "server-only";
import type { z } from "zod";
import { ApiError } from "./errors";

export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request data valid JSON nahi hai.");
  }
  return schema.parse(body);
}

export async function parseFormData(
  request: Request,
  invalidMessage = "Audio form sahi nahi hai."
): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new ApiError(400, "INVALID_FORM", invalidMessage);
  }
}

export function formString(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === "string" ? value : null;
}

export function formInteger(form: FormData, key: string): number | null {
  const raw = formString(form, key);
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) ? parsed : null;
}

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export interface AudioUpload {
  blob: Blob;
  fileName: string;
}

export function requireAudioUpload(
  form: FormData,
  options: { tooLargeMessage: string; defaultFileName: string }
): AudioUpload {
  const audio = form.get("audio");
  if (!audio || typeof audio === "string") {
    throw new ApiError(400, "MISSING_AUDIO", "Audio recording bhejo.");
  }
  if (audio.size === 0) {
    throw new ApiError(400, "EMPTY_AUDIO", "Recording khali hai — phir se record karo.");
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    throw new ApiError(413, "AUDIO_TOO_LARGE", options.tooLargeMessage);
  }
  return { blob: audio, fileName: audio.name || options.defaultFileName };
}
