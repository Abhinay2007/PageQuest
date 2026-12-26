import { describe, expect, it } from "vitest";
import {
  AiGenerationError,
  ProviderError,
  QuizGenerationError,
} from "@/lib/errors";
import { MissingEnvError } from "@/lib/env";
import { ApiError, errorResponse } from "./errors";

describe("errorResponse", () => {
  it("maps ProviderError kinds to stable client codes", async () => {
    const cases = [
      [new ProviderError("no credits", { kind: "credits" }), 503, "AI_CREDITS_EXHAUSTED"],
      [new ProviderError("slow down", { status: 429 }), 429, "AI_RATE_LIMITED"],
      [new ProviderError("bad key", { status: 401 }), 503, "AI_NOT_CONFIGURED"],
      [new ProviderError("timed out", { kind: "timeout" }), 504, "AI_TIMEOUT"],
      [new ProviderError("upstream", { status: 502 }), 502, "AI_PROVIDER_ERROR"],
    ] as const;

    for (const [error, status, code] of cases) {
      const response = errorResponse(error);
      expect(response.status).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toMatchObject({ code });
    }
  });

  it("maps generation and config failures without leaking internals", async () => {
    const quiz = errorResponse(new QuizGenerationError("raw provider body"));
    expect(quiz.status).toBe(502);
    const quizBody = (await quiz.json()) as { code: string; error: string };
    expect(quizBody.code).toBe("QUIZ_GENERATION_FAILED");
    expect(quizBody.error).not.toContain("raw provider body");

    const ai = errorResponse(new AiGenerationError("raw model output"));
    expect(ai.status).toBe(502);
    await expect(ai.json()).resolves.toMatchObject({ code: "AI_GENERATION_FAILED" });

    const env = errorResponse(new MissingEnvError("SARVAM_API_KEY"));
    expect(env.status).toBe(503);
    const envBody = (await env.json()) as { code: string; error: string };
    expect(envBody.code).toBe("SERVICE_NOT_CONFIGURED");
    expect(envBody.error).not.toContain("SARVAM_API_KEY");
  });

  it("maps ApiError and unknown errors", async () => {
    const api = errorResponse(new ApiError(422, "BAD_INPUT", "Invalid"));
    expect(api.status).toBe(422);
    await expect(api.json()).resolves.toEqual({ error: "Invalid", code: "BAD_INPUT" });

    const unknown = errorResponse(new Error("secret stack"));
    expect(unknown.status).toBe(500);
    await expect(unknown.json()).resolves.toEqual({
      error: "Kuch galat ho gaya — thodi der baad try karo.",
      code: "INTERNAL_ERROR",
    });
  });
});
