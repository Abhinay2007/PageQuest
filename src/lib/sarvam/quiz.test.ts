import { describe, expect, it } from "vitest";
import { MAX_PASSAGE_CHARS_FOR_QUIZ, selectQuizPassageExcerpt } from "./quiz";

describe("selectQuizPassageExcerpt", () => {
  it("returns short passages unchanged without an excerpt flag", () => {
    expect(selectQuizPassageExcerpt("  Short passage text.  ")).toEqual({
      text: "Short passage text.",
      truncated: false,
    });
  });

  it("prefers a paragraph boundary when truncating a long passage", () => {
    const paragraphs = Array.from(
      { length: 12 },
      (_, index) => `Paragraph ${index + 1}. ` + `word${index} `.repeat(120).trim() + "."
    );
    const full = paragraphs.join("\n\n");
    expect(full.length).toBeGreaterThan(MAX_PASSAGE_CHARS_FOR_QUIZ);

    const excerpt = selectQuizPassageExcerpt(full);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.length).toBeLessThanOrEqual(MAX_PASSAGE_CHARS_FOR_QUIZ);
    expect(excerpt.text.endsWith(".")).toBe(true);
    expect(full.slice(excerpt.text.length).startsWith("\n\n")).toBe(true);
    expect(full.startsWith(excerpt.text)).toBe(true);
  });

  it("falls back to a sentence boundary when a paragraph is long", () => {
    const sentence = "This is one complete sentence for the quiz. ";
    const full = sentence.repeat(200);
    const excerpt = selectQuizPassageExcerpt(full, 400);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.length).toBeLessThanOrEqual(400);
    expect(excerpt.text.endsWith(".")).toBe(true);
    expect(full.startsWith(excerpt.text)).toBe(true);
  });

  it("supports Devanagari sentence endings", () => {
    const sentence = "यह एक पूरा वाक्य है। ";
    const full = sentence.repeat(200);
    const excerpt = selectQuizPassageExcerpt(full, 300);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.endsWith("।")).toBe(true);
  });

  it("truncates on a word boundary when there are no sentence marks", () => {
    const full = Array.from({ length: 300 }, (_, index) => `token${index}`).join(" ");
    const excerpt = selectQuizPassageExcerpt(full, 200);
    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.length).toBeLessThanOrEqual(200);
    expect(excerpt.text.split(" ").every((part) => /^token\d+$/.test(part))).toBe(true);
    expect(full.startsWith(`${excerpt.text} `)).toBe(true);
    expect(excerpt.text.endsWith(" ")).toBe(false);
  });

  it("hard-cuts a single token longer than the limit", () => {
    const excerpt = selectQuizPassageExcerpt("a".repeat(300), 120);
    expect(excerpt).toEqual({ text: "a".repeat(120), truncated: true });
  });
});
