import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { sarvamJson } from "./client";
import type { Lang } from "@/content/passages";
import { parseQuizContent, type GeneratedQuiz } from "./quiz-parse";

export {
  generatedQuizSchema,
  parseQuizContent,
  quizQuestionSchema,
  type GeneratedQuiz,
  type QuizParseResult,
  type QuizQuestion,
} from "./quiz-parse";

export const CHAT_COMPLETIONS_PATH = "/v2/chat/completions";
export const QUIZ_PROMPT_VERSION = "v2";

export const MAX_PASSAGE_CHARS_FOR_QUIZ = 6000;

export class QuizGenerationError extends Error {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "QuizGenerationError";
  }
}

function buildPrompt(passageText: string, language: Lang): string {
  const languageName = language === "hi" ? "Hindi (Devanagari script)" : "English";
  return `You are the quiz master for PageQuest, a reading app for Indian students.
Create exactly 3 multiple-choice comprehension questions based ONLY on the passage below, written in ${languageName}.

Rules:
- Each question must have exactly 4 plausible, distinct options and exactly one correct option.
- "correctIndex" is the zero-based index of the correct option.
- "explanation" is one short sentence explaining why the correct option is right, using facts from the passage.
- "rubric" is one short sentence naming the key fact a student's own answer must mention to be considered correct (used to judge spoken or written answers).
- Every question must be answerable only from the passage. Never ask about things outside it.
- No markdown, no extra commentary: return ONLY one JSON object in the required shape.

Required shape (the "questions" value is a JSON array of exactly 3 separate objects, not one object with extra keys):
{
  "questions": [
    {"question": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "...", "rubric": "..."},
    {"question": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "...", "rubric": "..."},
    {"question": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "...", "rubric": "..."}
  ]
}

Passage:
"""
${passageText.slice(0, MAX_PASSAGE_CHARS_FOR_QUIZ)}
"""`;
}

interface ModelMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface QuizCompletionResult {
  content: string;
  finishReason: string | null;
}

async function requestQuizCompletion(
  messages: ModelMessage[],
  maxTokens: number
): Promise<QuizCompletionResult> {
  const env = getSarvamEnv();
  const data = await sarvamJson<{
    choices?: {
      message?: { content?: string | Array<{ type?: string; text?: string }> };
      finish_reason?: string | null;
    }[];
  }>(
    CHAT_COMPLETIONS_PATH,
    {
      method: "POST",
      body: JSON.stringify({
        model: env.SARVAM_LLM_MODEL,
        messages,
        temperature: 0.3,
        max_tokens: maxTokens,
      }),
    },
    { timeoutMs: 45_000, retries: 1 }
  );

  const rawContent = data.choices?.[0]?.message?.content;
  const content =
    typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((part) => part.text ?? "").join("")
        : "";

  return {
    content,
    finishReason: data.choices?.[0]?.finish_reason ?? null,
  };
}

/**
 * Generate a 3-question comprehension quiz using Sarvam 105B
 * (OpenAI-compatible chat completions, reasoning-off conversations model).
 * One corrective retry is made if the model returns empty/invalid JSON.
 */
export async function generateQuiz(passageText: string, language: Lang): Promise<GeneratedQuiz> {
  const text = passageText.trim();
  if (text.length < 100) {
    throw new QuizGenerationError("Passage is too short to generate a quiz");
  }

  const systemMessage: ModelMessage = {
    role: "system",
    content:
      "You are a precise quiz generator. Output only valid JSON with no markdown fences or extra text.",
  };
  const userMessage: ModelMessage = { role: "user", content: buildPrompt(text, language) };

  const first = await requestQuizCompletion([systemMessage, userMessage], 1800);
  if (first.content) {
    const firstParse = parseQuizContent(first.content);
    if (firstParse.ok) return firstParse.quiz;

    // One corrective retry, showing the model its previous answer and the exact problem.
    const correction = `Your previous response could not be used (${firstParse.reason}). Return ONLY the corrected JSON object matching the required shape: an object with a "questions" array of exactly 3 separate question objects.`;
    const retry = await requestQuizCompletion(
      [
        systemMessage,
        userMessage,
        { role: "assistant", content: first.content },
        { role: "user", content: correction },
      ],
      2400
    );

    if (retry.content) {
      const retryParse = parseQuizContent(retry.content);
      if (retryParse.ok) return retryParse.quiz;
      throw new QuizGenerationError(`Generated quiz was invalid after retry: ${retryParse.reason}`);
    }
    throw new QuizGenerationError("Sarvam returned an empty quiz response on retry");
  }

  throw new QuizGenerationError(
    `Sarvam returned an empty quiz response${first.finishReason ? ` (finish_reason: ${first.finishReason})` : ""}`
  );
}
