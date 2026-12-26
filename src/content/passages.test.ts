import { describe, expect, it } from "vitest";
import { BOOKS, PASSAGES, bookById, passageById } from "./passages";
import { LANG_CODES } from "./languages";

describe("curated content catalog", () => {
  it("has unique book and passage ids and keeps every passage in a real book", () => {
    expect(BOOKS).toHaveLength(4);
    expect(PASSAGES).toHaveLength(19);
    expect(new Set(BOOKS.map((book) => book.id)).size).toBe(BOOKS.length);
    expect(new Set(PASSAGES.map((passage) => passage.id)).size).toBe(PASSAGES.length);

    for (const passage of PASSAGES) {
      expect(bookById(passage.bookId)).toBeDefined();
      expect(passage.title.trim().length).toBeGreaterThan(0);
      expect(passage.paragraphs.length).toBeGreaterThan(0);
      expect(passage.funFact.trim().length).toBeGreaterThan(0);
      expect(LANG_CODES).toContain(passage.lang);
    }
  });

  it("includes a Kabir book and places the Kabir dohe there", () => {
    expect(bookById("kabir")).toMatchObject({ id: "kabir", title: "Kabir ke Dohe" });
    expect(passageById("prem-03")).toMatchObject({ id: "prem-03", bookId: "kabir" });
    const kabirPassages = PASSAGES.filter((passage) => passage.bookId === "kabir");
    expect(kabirPassages.map((passage) => passage.id)).toEqual(["prem-03"]);
  });

  it("covers all 11 supported languages across curated passages", () => {
    const languages = new Set(PASSAGES.map((passage) => passage.lang));
    for (const code of LANG_CODES) {
      expect(languages.has(code)).toBe(true);
    }
  });

  it("returns undefined for unknown ids", () => {
    expect(bookById("missing")).toBeUndefined();
    expect(passageById("missing")).toBeUndefined();
  });
});
