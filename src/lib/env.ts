import "server-only";
import { z } from "zod";

const sarvamEnvSchema = z.object({
  SARVAM_API_KEY: z.string().trim().min(1, "SARVAM_API_KEY is missing"),
  // Hindi narration voice override only; other languages use verified per-language speakers.
  SARVAM_TTS_SPEAKER: z.string().trim().min(1).default("aparna_hi_customer"),
  SARVAM_LLM_MODEL: z.string().trim().min(1).default("sarvam-105b-conversations"),
  SARVAM_STT_MODEL: z.string().trim().min(1).default("saaras:v4"),
  SARVAM_PRISM_MODEL: z.string().trim().min(1).default("sarvam-prism"),
  SARVAM_DICTATE_MODEL: z.string().trim().min(1).default("dictate-v1"),
  SARVAM_EMBEDDING_MODEL: z.string().trim().min(1).default("embeddinggemma-2"),
});

const supabasePublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is missing"),
});

const supabaseAdminEnvSchema = supabasePublicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1, "SUPABASE_SERVICE_ROLE_KEY is missing"),
});

export type SarvamEnv = z.infer<typeof sarvamEnvSchema>;
export type SupabasePublicEnv = z.infer<typeof supabasePublicEnvSchema>;
export type SupabaseAdminEnv = z.infer<typeof supabaseAdminEnvSchema>;

export class MissingEnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingEnvError";
  }
}

function parseEnv<T>(schema: z.ZodType<T>, source: Record<string, string | undefined>): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new MissingEnvError(`Invalid or missing environment configuration — ${issues}`);
  }
  return result.data;
}

export function getSarvamEnv(): SarvamEnv {
  return parseEnv(sarvamEnvSchema, {
    SARVAM_API_KEY: process.env.SARVAM_API_KEY,
    SARVAM_TTS_SPEAKER: process.env.SARVAM_TTS_SPEAKER || undefined,
    SARVAM_LLM_MODEL: process.env.SARVAM_LLM_MODEL || undefined,
    SARVAM_STT_MODEL: process.env.SARVAM_STT_MODEL || undefined,
    SARVAM_PRISM_MODEL: process.env.SARVAM_PRISM_MODEL || undefined,
    SARVAM_DICTATE_MODEL: process.env.SARVAM_DICTATE_MODEL || undefined,
    SARVAM_EMBEDDING_MODEL: process.env.SARVAM_EMBEDDING_MODEL || undefined,
  });
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  return parseEnv(supabasePublicEnvSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

export function getSupabaseAdminEnv(): SupabaseAdminEnv {
  return parseEnv(supabaseAdminEnvSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
}
