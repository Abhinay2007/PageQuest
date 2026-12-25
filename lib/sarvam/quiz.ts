import type { QuizQuestion } from "../content/passages";

const CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";

/**
 * Sarvam-105B via Token Factory (verified from Sarvam docs):
 * POST /v2/chat/completions, OpenAI-compatible, model "sarvam-105b-conversations"
 * (reasoning-off variant — fast JSON generation). Set max_tokens explicitly on v2.
 */
function extractJson(content: string): unknown {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) throw new Error("NO_JSON");
  return JSON.parse(content.slice(start, end + 1));
}

function validate(raw: unknown): QuizQuestion[] {
  const qs = (raw as { questions?: unknown })?.questions;
  if (!Array.isArray(qs) || qs.length !== 3) throw new Error("BAD_QUIZ_SHAPE");
  return qs.map((q) => {
    const item = q as QuizQuestion;
    if (
      typeof item.question !== "string" ||
      !Array.isArray(item.options) ||
      item.options.length !== 4 ||
      typeof item.correctIndex !== "number" ||
      item.correctIndex < 0 ||
      item.correctIndex > 3 ||
      typeof item.explanation !== "string"
    ) {
      throw new Error("BAD_QUIZ_ITEM");
    }
    return item;
  });
}

export async function generateQuiz(text: string, language: "hi" | "en"): Promise<QuizQuestion[]> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("NO_API_KEY");
  const langName = language === "hi" ? "Hindi (Devanagari script)" : "English";
  const prompt = `You are a quiz maker for a reading app for Indian students.
Read the passage below and create exactly 3 multiple-choice comprehension questions about it, in ${langName}.
Each question must have exactly 4 options and exactly one correct answer.
Base every question only on facts in the passage. Keep the explanation to one short sentence.

Return ONLY valid JSON in this exact shape:
{"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]}

Passage:
"""
${text.slice(0, 6000)}
"""`;
  const res = await fetch(CHAT_URL, {
    method: "POST",
    headers: {
      "api-subscription-key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.SARVAM_LLM_MODEL || "sarvam-105b-conversations",
      messages: [
        { role: "system", content: "You output only valid JSON. No markdown fences, no extra text." },
        { role: "user", content: prompt },
      ],
      temperature: 0.4,
      max_tokens: 1500,
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`QUIZ_FAILED_${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  return validate(extractJson(content));
}
