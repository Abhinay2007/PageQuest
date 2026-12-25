import "server-only";
import { ZodError } from "zod";
import { MissingEnvError } from "@/lib/env";
import { AiGenerationError } from "@/lib/sarvam/chat";
import { SarvamError } from "@/lib/sarvam/client";
import { QuizGenerationError } from "@/lib/sarvam/quiz";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: message, code }, { status });
}

/** Next.js internal control-flow errors (prerender bailouts, redirects) must propagate untouched. */
function isNextInternalError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_");
}

/** Convert any thrown error into a safe JSON error response (never leaks secrets or raw internals). */
export function errorResponse(error: unknown): Response {
  if (isNextInternalError(error)) {
    throw error;
  }

  if (error instanceof ApiError) {
    return jsonError(error.status, error.code, error.message);
  }

  if (error instanceof MissingEnvError) {
    console.error("[api] configuration error:", error.message);
    return jsonError(503, "SERVICE_NOT_CONFIGURED", "Service abhi configure nahi hua hai — thodi der baad try karo.");
  }

  if (error instanceof ZodError) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      error.issues[0]?.message ?? "Request data valid nahi hai."
    );
  }

  if (error instanceof QuizGenerationError) {
    console.error("[api] quiz generation failed:", error.message);
    return jsonError(502, "QUIZ_GENERATION_FAILED", "Boss abhi quiz nahi bana paya — thodi der baad try karo.");
  }

  if (error instanceof AiGenerationError) {
    console.error("[api] AI output generation failed:", error.message);
    return jsonError(502, "AI_GENERATION_FAILED", "AI abhi sahi jawab nahi de paya — thodi der baad try karo.");
  }

  if (error instanceof SarvamError) {
    if (error.status === 402) {
      return jsonError(503, "AI_CREDITS_EXHAUSTED", "Sarvam credits abhi available nahi hain — baad me try karo.");
    }
    if (error.status === 429) {
      return jsonError(429, "AI_RATE_LIMITED", "AI par abhi bahut requests hain — ek pal me phir try karo.");
    }
    if (error.status === 403) {
      console.error("[api] Sarvam auth failed:", error.message);
      return jsonError(503, "AI_NOT_CONFIGURED", "AI service abhi configure nahi hui hai.");
    }
    if (error.status === null && /timed out/i.test(error.message)) {
      return jsonError(504, "AI_TIMEOUT", "AI ne time par jawab nahi diya — phir try karo.");
    }
    console.error("[api] Sarvam request failed:", error.status, error.code, error.message);
    return jsonError(502, "AI_PROVIDER_ERROR", "AI abhi jawab nahi de paya — thodi der baad try karo.");
  }

  console.error("[api] unexpected error:", error);
  return jsonError(500, "INTERNAL_ERROR", "Kuch galat ho gaya — thodi der baad try karo.");
}
