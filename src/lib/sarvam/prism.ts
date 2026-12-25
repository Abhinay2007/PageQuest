import "server-only";
import { z } from "zod";
import { getSarvamEnv } from "@/lib/env";
import { SarvamError, sarvamJson } from "./client";

export const PRISM_PATH = "/v2/systemone";
export const PRISM_MAX_INPUT_TOKENS = 32_768;

export type PrismState = string | Record<string, unknown> | unknown[];

export type PrismQuestion =
  | {
      type: "noul";
      instructions?: string;
      criteria?: { true: string; false: string };
    }
  | {
      type: "choice";
      instructions?: string;
      criteria: Record<string, string>;
    }
  | {
      type: "score";
      instructions?: string;
      criteria: string[];
    };

export interface PrismNoulAnswer {
  type: "noul";
  /** Probability (0..1) that the answer is yes. */
  noul: number;
}

export interface PrismChoiceAnswer {
  type: "choice";
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
}

export interface PrismScoreAnswer {
  type: "score";
  score: number;
  confidence: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
}

export type PrismAnswer = PrismNoulAnswer | PrismChoiceAnswer | PrismScoreAnswer;

const noulSchema = z.object({ type: z.literal("noul"), noul: z.number().min(0).max(1) });
const choiceSchema = z.object({
  type: z.literal("choice"),
  choice: z.string(),
  confidence: z.number().min(0).max(1),
  probabilities: z.record(z.string(), z.number()),
});
const scoreSchema = z.object({
  type: z.literal("score"),
  score: z.number(),
  confidence: z.number().min(0).max(1),
  legend: z.record(z.string(), z.string()),
  probabilities: z.record(z.string(), z.number()),
});

function validateQuestion(question: PrismQuestion): void {
  if (question.type === "choice") {
    const count = Object.keys(question.criteria).length;
    if (count < 2 || count > 255) {
      throw new SarvamError("Prism choice questions require 2–255 options", { code: "BAD_PRISM_QUESTION" });
    }
  }
  if (question.type === "score") {
    if (question.criteria.length < 2 || question.criteria.length > 10) {
      throw new SarvamError("Prism score questions require 2–10 levels", { code: "BAD_PRISM_QUESTION" });
    }
  }
}

/**
 * Sarvam Prism decision model (`sarvam-prism`).
 * Sends a state plus typed questions and returns calibrated answers.
 * No generation fields may be sent (temperature/max_tokens/images are rejected by the API).
 */
export async function prismDecide<Q extends Record<string, PrismQuestion>>(
  state: PrismState,
  questions: Q
): Promise<{ [K in keyof Q]: PrismAnswer }> {
  const env = getSarvamEnv();
  const entries = Object.entries(questions);
  if (entries.length === 0) {
    throw new SarvamError("At least one Prism question is required", { code: "NO_QUESTIONS" });
  }
  for (const [, question] of entries) validateQuestion(question);

  const data = await sarvamJson<{ answers?: Record<string, unknown> }>(
    PRISM_PATH,
    {
      method: "POST",
      body: JSON.stringify({
        model: env.SARVAM_PRISM_MODEL,
        state,
        questions,
      }),
    },
    { timeoutMs: 60_000, retries: 1 }
  );

  if (!data.answers || typeof data.answers !== "object") {
    throw new SarvamError("Prism returned no answers", { code: "EMPTY_PRISM_RESPONSE" });
  }

  const result: Record<string, PrismAnswer> = {};
  for (const [key, question] of entries) {
    const raw = data.answers[key];
    const schema =
      question.type === "noul" ? noulSchema : question.type === "choice" ? choiceSchema : scoreSchema;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      throw new SarvamError(`Prism answer for "${key}" failed validation`, {
        code: "BAD_PRISM_ANSWER",
        cause: parsed.error,
      });
    }
    result[key] = parsed.data;
  }

  return result as { [K in keyof Q]: PrismAnswer };
}
