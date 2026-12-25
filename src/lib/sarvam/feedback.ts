import "server-only";
import type { Lang } from "@/content/passages";
import { sarvamChat } from "./chat";

export interface OpenAnswerFeedbackInput {
  question: string;
  rubric: string;
  studentAnswer: string;
  correct: boolean;
  explanation: string;
  language: Lang;
}

/** One short Hinglish coach sentence from 105B after an open answer is judged. */
export async function generateOpenAnswerFeedback(input: OpenAnswerFeedbackInput): Promise<string> {
  const style =
    input.language === "hi"
      ? "Hinglish (Roman Hindi mixed with simple English)"
      : "simple Hinglish (Roman Hindi mixed with English)";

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
    throw new Error("Model returned empty feedback");
  }
  return text;
}
