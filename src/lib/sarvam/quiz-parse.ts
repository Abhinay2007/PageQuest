import { z } from "zod";
import { QUIZ_OPTION_COUNT, QUIZ_QUESTION_COUNT } from "@/lib/game/rules";

export const quizQuestionSchema = z
  .object({
    question: z.string().trim().min(5),
    options: z.array(z.string().trim().min(1)).length(QUIZ_OPTION_COUNT),
    correctIndex: z.number().int().min(0).max(QUIZ_OPTION_COUNT - 1),
    explanation: z.string().trim().min(1),
    /** Key idea a spoken/written answer must convey, used for voice/open-answer judging. */
    rubric: z.string().trim().min(1),
  })
  .superRefine((question, ctx) => {
    const normalized = question.options.map((option) => option.trim().toLowerCase());
    if (new Set(normalized).size !== normalized.length) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Options must be distinct",
      });
    }
  });

export const generatedQuizSchema = z.object({
  questions: z.array(quizQuestionSchema).length(QUIZ_QUESTION_COUNT),
});

export type QuizQuestion = z.infer<typeof quizQuestionSchema>;
export type GeneratedQuiz = z.infer<typeof generatedQuizSchema>;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractJsonObject(content: string): unknown {
  const withoutFences = content.replace(/```(?:json)?/gi, "").trim();
  const start = withoutFences.indexOf("{");
  const end = withoutFences.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model output did not contain a JSON object");
  }
  return JSON.parse(withoutFences.slice(start, end + 1));
}

const NESTED_QUESTION_KEY = /^question[\s_-]?(\d+)$/i;

/**
 * 105B sometimes nests extra questions inside the first question object
 * (`question_2`, `question_3`) instead of putting all three in the array.
 * Flatten those back into normal question objects before schema validation.
 */
function flattenQuestionEntry(entry: unknown): unknown[] {
  if (!isRecord(entry)) return [entry];

  const base: JsonRecord = {};
  const nested: { index: number; value: unknown }[] = [];

  for (const [key, value] of Object.entries(entry)) {
    const match = NESTED_QUESTION_KEY.exec(key);
    if (match && isRecord(value)) {
      nested.push({ index: Number(match[1]), value });
    } else {
      base[key] = value;
    }
  }

  if (nested.length === 0) return [entry];

  nested.sort((a, b) => a.index - b.index);
  return [base, ...nested.flatMap((item) => flattenQuestionEntry(item.value))];
}

function normalizeQuizPayload(payload: unknown): unknown {
  if (Array.isArray(payload)) {
    return { questions: payload.flatMap(flattenQuestionEntry) };
  }
  if (!isRecord(payload)) return payload;

  const rawQuestions = payload.questions;
  if (Array.isArray(rawQuestions)) {
    return { ...payload, questions: rawQuestions.flatMap(flattenQuestionEntry) };
  }

  // Also tolerate `questions` given as an object keyed by question number.
  if (isRecord(rawQuestions)) {
    const ordered = Object.entries(rawQuestions)
      .map(([key, value], position) => {
        const digits = key.match(/(\d+)/);
        return { order: digits ? Number(digits[1]) : position, value };
      })
      .sort((a, b) => a.order - b.order);
    return { ...payload, questions: ordered.flatMap((item) => flattenQuestionEntry(item.value)) };
  }

  return payload;
}

export type QuizParseResult = { ok: true; quiz: GeneratedQuiz } | { ok: false; reason: string };

/** Parse and validate raw 105B quiz text (tolerates fences and nested question keys). */
export function parseQuizContent(content: string): QuizParseResult {
  let payload: unknown;
  try {
    payload = extractJsonObject(content);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Model output was not valid JSON",
    };
  }

  const parsed = generatedQuizSchema.safeParse(normalizeQuizPayload(payload));
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    return { ok: false, reason: `Schema validation failed: ${issues}` };
  }

  return { ok: true, quiz: parsed.data };
}
