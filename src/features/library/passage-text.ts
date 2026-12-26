import { DEFAULT_LANG, type Lang } from "@/content/languages";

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

/**
 * Script ranges for the supported Indian languages plus Latin/English.
 * Devanagari cannot distinguish Hindi from Marathi, so Devanagari defaults to
 * Hindi; callers may pass an explicit `lang` override (e.g. `mr`).
 */
const SCRIPT_PATTERNS: ReadonlyArray<{ lang: Lang; pattern: RegExp }> = [
  { lang: "hi", pattern: /[\u0900-\u097F]/g }, // Devanagari
  { lang: "bn", pattern: /[\u0980-\u09FF]/g }, // Bengali
  { lang: "pa", pattern: /[\u0A00-\u0A7F]/g }, // Gurmukhi (Punjabi)
  { lang: "gu", pattern: /[\u0A80-\u0AFF]/g }, // Gujarati
  { lang: "od", pattern: /[\u0B00-\u0B7F]/g }, // Odia
  { lang: "ta", pattern: /[\u0B80-\u0BFF]/g }, // Tamil
  { lang: "te", pattern: /[\u0C00-\u0C7F]/g }, // Telugu
  { lang: "kn", pattern: /[\u0C80-\u0CFF]/g }, // Kannada
  { lang: "ml", pattern: /[\u0D00-\u0D7F]/g }, // Malayalam
  { lang: "en", pattern: /[A-Za-z]/g }, // Latin (English)
];

/**
 * Detect language from the dominant script in the text.
 * Unknown/no-script text falls back to Hindi; Devanagari text defaults to
 * Hindi (use the explicit `lang` field for Marathi custom passages).
 */
export function detectPassageLanguage(text: string): Lang {
  let bestLang: Lang = DEFAULT_LANG;
  let bestCount = 0;
  for (const { lang, pattern } of SCRIPT_PATTERNS) {
    const count = (text.match(pattern) ?? []).length;
    // Strictly greater keeps the earlier language on ties (Hindi over English).
    if (count > bestCount) {
      bestLang = lang;
      bestCount = count;
    }
  }
  return bestLang;
}

/** Rough reading-time estimate (180 words/minute, minimum 1 minute). */
export function estimatePassageMinutes(paragraphs: string[]): number {
  const words = paragraphs.join(" ").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}
