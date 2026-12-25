import { describe, expect, it } from "vitest";
import { normalizeSpokenWords, scoreReadAloud } from "./score";

describe("scoreReadAloud", () => {
  it("scores an exact reading as 100%", () => {
    const result = scoreReadAloud("The quick brown fox jumps over the lazy dog.", "the quick brown fox jumps over the lazy dog");
    expect(result.accuracy).toBe(1);
    expect(result.accuracyPercent).toBe(100);
    expect(result.matchedWords).toBe(9);
    expect(result.targetWords).toBe(9);
    expect(result.missedWords).toEqual([]);
  });

  it("reports missed unique words when the reader skips words", () => {
    const result = scoreReadAloud("the quick brown fox jumps", "the brown fox");
    expect(result.matchedWords).toBe(3);
    expect(result.targetWords).toBe(5);
    expect(result.accuracy).toBe(0.6);
    expect(result.accuracyPercent).toBe(60);
    expect(result.missedWords).toEqual(["quick", "jumps"]);
  });

  it("does not penalise extra spoken words", () => {
    const result = scoreReadAloud("the quick brown fox", "um the quick brown fox um again");
    expect(result.targetWords).toBe(4);
    expect(result.spokenWords).toBe(7);
    expect(result.accuracy).toBe(1);
    expect(result.missedWords).toEqual([]);
  });

  it("keeps Devanagari vowel signs (matras) intact when normalizing", () => {
    expect(normalizeSpokenWords("राम ने कहानी सुनी।")).toEqual(["राम", "ने", "कहानी", "सुनी"]);
    // 'कहानी' (long i) and 'कहानि' (short i) are different words; a buggy normalizer would strip matras and match them.
    const result = scoreReadAloud("कहानी", "कहानि");
    expect(result.accuracy).toBe(0);
    expect(result.missedWords).toEqual(["कहानी"]);
  });

  it("scores Hindi text across danda and punctuation", () => {
    const result = scoreReadAloud(
      "राम घर गया। सीता भी आई।",
      "राम घर गया सीता भी आई"
    );
    expect(result.accuracy).toBe(1);
    expect(result.targetWords).toBe(6);
  });

  it("returns 0 when nothing was spoken", () => {
    const result = scoreReadAloud("नमस्ते दोस्तों", "");
    expect(result.accuracy).toBe(0);
    expect(result.accuracyPercent).toBe(0);
    expect(result.spokenWords).toBe(0);
    expect(result.missedWords).toEqual(["नमस्ते", "दोस्तों"]);
  });

  it("handles empty target text safely", () => {
    const result = scoreReadAloud("", "hello");
    expect(result.targetWords).toBe(0);
    expect(result.accuracy).toBe(0);
    expect(result.missedWords).toEqual([]);
  });
});
