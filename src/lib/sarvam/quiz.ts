import "server-only";
import { QuizGenerationError } from "@/lib/errors";
import { languagePromptName, type Lang } from "@/content/languages";
import { sarvamChat, type ChatMessage } from "./chat";
import { parseQuizContent, type GeneratedQuiz } from "./quiz-parse";

export {
  generatedQuizSchema,
  parseQuizContent,
  quizQuestionSchema,
  type GeneratedQuiz,
  type QuizParseResult,
  type QuizQuestion,
} from "./quiz-parse";
export { QuizGenerationError } from "@/lib/errors";

export const QUIZ_PROMPT_VERSION = "v2";

export const MAX_PASSAGE_CHARS_FOR_QUIZ = 6000;

export interface QuizPassageExcerpt {
  text: string;
  truncated: boolean;
}

/**
 * Keep quiz input within the model budget without slicing mid-word/mid-sentence.
 * Prefers paragraph breaks, then sentence boundaries, then word boundaries.
 */
export function selectQuizPassageExcerpt(
  passageText: string,
  maxChars: number = MAX_PASSAGE_CHARS_FOR_QUIZ
): QuizPassageExcerpt {
  const cleaned = passageText.trim();
  if (maxChars < 1) {
    throw new Error("maxChars must be positive");
  }
  if (cleaned.length <= maxChars) {
    return { text: cleaned, truncated: false };
  }

  const prefix = cleaned.slice(0, maxChars);
  const minPreferredBreak = Math.floor(maxChars * 0.5);

  const paragraphBreak = prefix.lastIndexOf("\n\n");
  if (paragraphBreak >= minPreferredBreak) {
    const text = prefix.slice(0, paragraphBreak).trimEnd();
    if (text) return { text, truncated: true };
  }

  let sentenceEnd = -1;
  const sentencePattern = /[.!?।॥…](?=\s)/g;
  for (const match of prefix.matchAll(sentencePattern)) {
    const end = (match.index ?? 0) + match[0].length;
    if (end >= minPreferredBreak) sentenceEnd = Math.max(sentenceEnd, end);
  }
  if (sentenceEnd > 0) {
    const text = prefix.slice(0, sentenceEnd).trimEnd();
    if (text) return { text, truncated: true };
  }

  const lastBreak = (minIndex: number): number => {
    for (let i = prefix.length - 1; i >= minIndex; i--) {
      if (/\s/.test(prefix[i])) return i;
    }
    return -1;
  };
  const preferredSpace = lastBreak(minPreferredBreak);
  const anySpace = preferredSpace >= 0 ? preferredSpace : lastBreak(0);
  if (anySpace > 0) {
    const text = prefix.slice(0, anySpace).trimEnd();
    if (text) return { text, truncated: true };
  }

  return { text: prefix.trimEnd(), truncated: true };
}

function buildPrompt(passageText: string, language: Lang): string {
  const languageName = languagePromptName(language);
  const excerpt = selectQuizPassageExcerpt(passageText);
  const passageHeading = excerpt.truncated
    ? "Passage excerpt (only this excerpt is provided; base every question strictly on it and never ask about parts outside it):"
    : "Passage:";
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

${passageHeading}
"""
${excerpt.text}
"""`;
}

function requestQuizCompletion(messages: ChatMessage[], maxTokens: number) {
  return sarvamChat({
    messages,
    temperature: 0.3,
    maxTokens,
    timeoutMs: 45_000,
    retries: 1,
  });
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

  const systemMessage: ChatMessage = {
    role: "system",
    content:
      "You are a precise quiz generator. Output only valid JSON with no markdown fences or extra text.",
  };
  const userMessage: ChatMessage = { role: "user", content: buildPrompt(text, language) };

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
