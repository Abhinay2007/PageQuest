import { describe, expect, it } from "vitest";
import { cosineSimilarity } from "./embeddings";

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors and -1 for opposites", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0, 0], [-1, 0, 0])).toBeCloseTo(-1);
  });

  it("handles orthogonal and zero vectors", () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });

  it("rejects mismatched or empty vectors", () => {
    expect(() => cosineSimilarity([], [])).toThrow();
    expect(() => cosineSimilarity([1, 2], [1])).toThrow();
  });
});
