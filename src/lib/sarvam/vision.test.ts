import { describe, expect, it } from "vitest";
import {
  DOCUMENT_AI_MAX_BYTES,
  extractParseTextFromResult,
  isSupportedDocumentFile,
  isTerminalParseStatus,
  documentExtension,
} from "./vision";

describe("Document AI helpers", () => {
  it("matches Sarvam's 100 MiB document limit", () => {
    expect(DOCUMENT_AI_MAX_BYTES).toBe(100 * 1024 * 1024);
  });

  it("accepts supported extensions case-insensitively and rejects GIF", () => {
    expect(isSupportedDocumentFile("Page.PDF")).toBe(true);
    expect(isSupportedDocumentFile("scan.jpeg")).toBe(true);
    expect(isSupportedDocumentFile("notes.docx")).toBe(true);
    expect(isSupportedDocumentFile("archive.zip")).toBe(true);
    expect(isSupportedDocumentFile("anim.gif")).toBe(false);
    expect(isSupportedDocumentFile("no-extension")).toBe(false);
    expect(documentExtension("scan.TIFF")).toBe("tiff");
  });

  it("identifies terminal job statuses", () => {
    expect(isTerminalParseStatus("pending")).toBe(false);
    expect(isTerminalParseStatus("running")).toBe(false);
    expect(isTerminalParseStatus("completed")).toBe(true);
    expect(isTerminalParseStatus("partially_completed")).toBe(true);
    expect(isTerminalParseStatus("failed")).toBe(true);
    expect(isTerminalParseStatus("rejected")).toBe(true);
  });

  it("extracts blocks in page and reading order", () => {
    const result = {
      type: "digitise",
      status: "completed",
      documents: [
        {
          filename: "page.pdf",
          pages: [
            {
              page_num: 2,
              blocks: [
                { text: "Page two later", reading_order: 2 },
                { text: "Page two first", reading_order: 1 },
              ],
            },
            {
              page_num: 1,
              blocks: [{ text: "Page one", reading_order: 1 }],
            },
          ],
        },
      ],
    };
    expect(extractParseTextFromResult(result)).toBe(
      "Page one\n\nPage two first\n\nPage two later"
    );
  });

  it("returns empty text for non-Parse payloads", () => {
    expect(extractParseTextFromResult({ type: "extract", documents: [] })).toBe("");
    expect(extractParseTextFromResult(null)).toBe("");
    expect(extractParseTextFromResult({ type: "digitise", documents: "bad" })).toBe("");
  });
});
