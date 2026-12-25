import type { Lang } from "@/content/passages";

export const CUSTOM_PASSAGE_MIN_CHARS = 100;
export const CUSTOM_PASSAGE_MAX_CHARS = 50_000;
export const CUSTOM_PARAGRAPH_MAX_CHARS = 2_000;
export const CUSTOM_PASSAGE_TITLE_MAX_CHARS = 120;
export const CUSTOM_PASSAGE_MAX_COUNT = 50;

/** Normalize line endings/spaces in pasted text without changing meaning. */
export function normalizePassageText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim();
}

function splitLongLine(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) return [line];
  const chunks: string[] = [];
  let current = "";
  for (const token of line.split(" ").filter(Boolean)) {
    if (token.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < token.length; i += maxChars) {
        chunks.push(token.slice(i, i + maxChars));
      }
      continue;
    }
    const next = current ? `${current} ${token}` : token;
    if (next.length > maxChars) {
      if (current) chunks.push(current);
      current = token;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Turn pasted user text into reader paragraphs.
 * - Blank lines and single line breaks both start a new paragraph.
 * - Any paragraph longer than `maxChars` is split on word boundaries.
 */
export function splitPassageIntoParagraphs(
  rawText: string,
  maxChars: number = CUSTOM_PARAGRAPH_MAX_CHARS
): string[] {
  const normalized = normalizePassageText(rawText);
  if (!normalized) return [];
  return normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => splitLongLine(line, maxChars));
}

/** Detect script-based language: Devanagari majority → Hindi, otherwise English. */
export function detectPassageLanguage(text: string): Lang {
  const devanagari = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (latin === 0) return "hi";
  if (devanagari === 0) return "en";
  return devanagari >= latin ? "hi" : "en";
}

/** Rough reading-time estimate (180 words/minute, minimum 1 minute). */
export function estimatePassageMinutes(paragraphs: string[]): number {
  const words = paragraphs.join(" ").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}
