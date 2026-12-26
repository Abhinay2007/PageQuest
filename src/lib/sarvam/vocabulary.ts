import "server-only";
import { z } from "zod";
import { languageInfo, type Lang } from "@/content/languages";
import { AiGenerationError, extractJsonFromContent, formatZodIssues, sarvamChat } from "./chat";

export const wordExplanationSchema = z.object({
  meaning: z.string().trim().min(2).max(240),
  example: z.string().trim().min(4).max(300),
});

export type WordExplanation = z.infer<typeof wordExplanationSchema>;

export interface WordExplanationInput {
  word: string;
  passageTitle: string;
  sentence: string;
  language: Lang;
}

function explanationLanguage(language: Lang): string {
  if (language === "hi") return "simple Hindi (Devanagari) with a short Hinglish gloss if helpful";
  if (language === "en") return "simple Hinglish (Roman Hindi mixed with English)";
  const info = languageInfo(language);
  return `simple ${info.englishName} (${info.script} script) with a short English gloss if helpful`;
}

function buildPrompt(input: WordExplanationInput): string {
  const explanationLanguageName = explanationLanguage(input.language);
  return `You are a friendly vocabulary helper for Indian students using PageQuest.
Explain the word "${input.word}" as it is used in this sentence from the passage "${input.passageTitle}".

Sentence:
"${input.sentence.slice(0, 1200)}"

Return ONLY valid JSON with two fields:
- "meaning": one short line in ${explanationLanguageName} giving the word's meaning in this context.
- "example": one simple example sentence in ${explanationLanguageName} using the word naturally.

Do not add markdown or any text outside the JSON object. Shape: {"meaning":"...","example":"..."}`;
}

function parseExplanation(content: string): WordExplanation {
  const payload = extractJsonFromContent(content);
  const parsed = wordExplanationSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AiGenerationError(`Word explanation failed validation: ${formatZodIssues(parsed.error.issues)}`);
  }
  return parsed.data;
}

/** Contextual word meaning + example from 105B (retries once on invalid output). */
export async function generateWordExplanation(input: WordExplanationInput): Promise<WordExplanation> {
  const system = {
    role: "system" as const,
    content:
      "You are a precise vocabulary helper. Output only valid JSON with no markdown fences or extra text.",
  };
  const user = { role: "user" as const, content: buildPrompt(input) };

  const first = await sarvamChat({
    messages: [system, user],
    maxTokens: 500,
    temperature: 0.4,
    timeoutMs: 30_000,
    retries: 1,
  });
  if (!first.content) {
    throw new AiGenerationError("Model returned an empty word explanation");
  }

  try {
    return parseExplanation(first.content);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Invalid word explanation";
    const retry = await sarvamChat({
      messages: [
        system,
        user,
        { role: "assistant", content: first.content },
        {
          role: "user",
          content: `Your previous response could not be used (${reason}). Return ONLY the corrected JSON object with "meaning" and "example".`,
        },
      ],
      maxTokens: 600,
      temperature: 0.4,
      timeoutMs: 30_000,
      retries: 1,
    });
    if (!retry.content) {
      throw new AiGenerationError("Model returned an empty word explanation on retry");
    }
    return parseExplanation(retry.content);
  }
}
