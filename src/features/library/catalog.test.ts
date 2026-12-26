import { describe, expect, it } from "vitest";
import { PASSAGES } from "@/content/passages";
import type { CustomPassageSummary } from "./server/custom-passages";
import {
  buildLibraryCatalog,
  buildProgressIndex,
  createEmptyProgress,
} from "./catalog";

const custom = (id: string, title: string): CustomPassageSummary => ({
  id,
  title,
  lang: "hi",
  source: "paste",
  paragraphCount: 2,
  estMinutes: 1,
  preview: "preview",
  createdAt: "2026-12-26T00:00:00.000Z",
});

describe("library catalog builder", () => {
  it("starts with zero progress for every curated passage", () => {
    const catalog = buildLibraryCatalog({
      completions: [],
      attempts: [],
      customPassages: [],
    });
    expect(catalog.books).toHaveLength(4);
    expect(catalog.totals).toEqual({
      books: 4,
      curatedPassages: PASSAGES.length,
      curatedCompleted: 0,
      customPassages: 0,
      customCompleted: 0,
    });
    for (const book of catalog.books) {
      expect(book.totalCount).toBe(book.passages.length);
      expect(book.completedCount).toBe(0);
      for (const passage of book.passages) {
        expect(passage.progress).toEqual(createEmptyProgress());
      }
    }
  });

  it("aggregates completions and best quiz score per passage", () => {
    const index = buildProgressIndex(
      [
        {
          passage_id: "panch-01",
          completions: 2,
          last_completed_at: "2026-12-26T10:00:00.000Z",
        },
      ],
      [
        { passage_id: "panch-01", score: 1, completed_at: "2026-12-25T10:00:00.000Z" },
        { passage_id: "panch-01", score: 3, completed_at: "2026-12-26T11:00:00.000Z" },
        { passage_id: "panch-02", score: 2, completed_at: "2026-12-26T12:00:00.000Z" },
      ]
    );

    expect(index.get("panch-01")).toEqual({
      completed: true,
      completions: 2,
      lastCompletedAt: "2026-12-26T10:00:00.000Z",
      quizAttempts: 2,
      bestQuizScore: 3,
      lastQuizAt: "2026-12-26T11:00:00.000Z",
    });
    expect(index.get("panch-02")).toEqual({
      completed: false,
      completions: 0,
      lastCompletedAt: null,
      quizAttempts: 1,
      bestQuizScore: 2,
      lastQuizAt: "2026-12-26T12:00:00.000Z",
    });
  });

  it("merges curated and custom passage progress into totals", () => {
    const catalog = buildLibraryCatalog({
      completions: [
        {
          passage_id: "panch-01",
          completions: 1,
          last_completed_at: "2026-12-26T10:00:00.000Z",
        },
        {
          passage_id: "11111111-1111-4111-8111-111111111111",
          completions: 3,
          last_completed_at: "2026-12-26T11:00:00.000Z",
        },
      ],
      attempts: [
        { passage_id: "panch-01", score: 2, completed_at: "2026-12-26T10:05:00.000Z" },
      ],
      customPassages: [
        custom("11111111-1111-4111-8111-111111111111", "Mera page"),
        custom("22222222-2222-4222-8222-222222222222", "Naya page"),
      ],
    });

    const panch = catalog.books
      .flatMap((book) => book.passages)
      .find((passage) => passage.id === "panch-01");
    expect(panch?.progress).toMatchObject({
      completed: true,
      completions: 1,
      quizAttempts: 1,
      bestQuizScore: 2,
    });
    expect(panch?.preview.length).toBeGreaterThan(0);
    expect(panch?.funFact.length).toBeGreaterThan(0);

    expect(catalog.books.find((book) => book.id === "panchatantra")?.completedCount).toBe(1);
    expect(catalog.customPassages[0].progress).toMatchObject({
      completed: true,
      completions: 3,
      quizAttempts: 0,
    });
    expect(catalog.customPassages[1].progress).toEqual(createEmptyProgress());
    expect(catalog.totals).toMatchObject({
      curatedCompleted: 1,
      customPassages: 2,
      customCompleted: 1,
    });
  });

  it("keeps the custom passage summary fields alongside progress", () => {
    const summary = custom("33333333-3333-4333-8333-333333333333", "Saved notes");
    const catalog = buildLibraryCatalog({
      completions: [],
      attempts: [],
      customPassages: [summary],
    });
    expect(catalog.customPassages[0]).toMatchObject({
      id: summary.id,
      title: summary.title,
      source: "paste",
      paragraphCount: 2,
      progress: createEmptyProgress(),
    });
  });
});
