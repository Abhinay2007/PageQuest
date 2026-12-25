import "server-only";
import { getSarvamEnv } from "@/lib/env";
import { sarvamJson } from "./client";

export { AiGenerationError, extractJsonFromContent, formatZodIssues } from "./generation";

export const CHAT_PATH = "/v2/chat/completions";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  retries?: number;
}

export interface ChatResult {
  content: string;
  finishReason: string | null;
}

/** Shared Sarvam 105B chat-completions call (OpenAI-compatible API). */
export async function sarvamChat(options: ChatOptions): Promise<ChatResult> {
  const env = getSarvamEnv();
  const data = await sarvamJson<{
    choices?: {
      message?: { content?: string | Array<{ type?: string; text?: string }> };
      finish_reason?: string | null;
    }[];
  }>(
    CHAT_PATH,
    {
      method: "POST",
      body: JSON.stringify({
        model: env.SARVAM_LLM_MODEL,
        messages: options.messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: options.maxTokens ?? 1200,
      }),
    },
    { timeoutMs: options.timeoutMs ?? 45_000, retries: options.retries ?? 1 }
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
