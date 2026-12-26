import "server-only";
import { languageInfo, type Lang } from "@/content/languages";
import { AiGenerationError } from "@/lib/errors";
import { sarvamChat } from "./chat";

export interface OpenAnswerFeedbackInput {
  question: string;
  rubric: string;
  studentAnswer: string;
  correct: boolean;
  explanation: string;
  language: Lang;
}

function feedbackLanguage(language: Lang): string {
  if (language === "hi") return "Hinglish (Roman Hindi mixed with simple English)";
  if (language === "en") return "simple Hinglish (Roman Hindi mixed with English)";
  const info = languageInfo(language);
  return `simple ${info.englishName} (${info.script} script), friendly and conversational`;
}

/** One short coach sentence from 105B after an open answer is judged. */
export async function generateOpenAnswerFeedback(input: OpenAnswerFeedbackInput): Promise<string> {
  const style = feedbackLanguage(input.language);

  const result = await sarvamChat({
    messages: [
      {
        role: "system",
        content:
          "You are a warm, concise reading coach for Indian students. Reply with one short feedback sentence. No markdown, no quotes.",
      },
      {
        role: "user",
        content: `Question: ${input.question}
Key idea a good answer needs: ${input.rubric}
Student's answer: ${input.studentAnswer}
Reference explanation: ${input.explanation}
The student's answer is ${input.correct ? "correct" : "not correct"}.
Write one friendly feedback sentence in ${style} (max 30 words). ${
          input.correct
            ? "Praise the specific idea and reinforce it."
            : "Gently tell them the key idea they missed, without being harsh."
        } Return only the sentence.`,
      },
    ],
    maxTokens: 160,
    temperature: 0.4,
    timeoutMs: 30_000,
    retries: 1,
  });

  const text = result.content
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
  if (!text) {
    throw new AiGenerationError("Model returned empty feedback");
  }
  return text;
}
