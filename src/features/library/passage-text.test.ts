import { describe, expect, it } from "vitest";
import {
  CUSTOM_PARAGRAPH_MAX_CHARS,
  detectPassageLanguage,
  estimatePassageMinutes,
  normalizePassageText,
  splitPassageIntoParagraphs,
} from "./passage-text";

describe("custom passage text helpers", () => {
  it("normalizes CRLF, NBSP and repeated spaces", () => {
    expect(normalizePassageText("  Hello\u00a0  world  \r\n\r\nNext   line \r\n")).toBe(
      "Hello world\n\nNext line"
    );
  });

  it("splits on blank lines and single line breaks", () => {
    expect(
      splitPassageIntoParagraphs("  first line\r\n\r\nsecond line \n third line  \n\n\n fourth ")
    ).toEqual(["first line", "second line", "third line", "fourth"]);
  });

  it("returns no paragraphs for empty text", () => {
    expect(splitPassageIntoParagraphs("   \n\n  ")).toEqual([]);
  });

  it("splits an overlong paragraph on word boundaries without losing words", () => {
    const words = Array.from({ length: 700 }, (_, i) => `shabd${i}`);
    const line = words.join(" ");
    expect(line.length).toBeGreaterThan(CUSTOM_PARAGRAPH_MAX_CHARS);

    const chunks = splitPassageIntoParagraphs(line);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(CUSTOM_PARAGRAPH_MAX_CHARS);
      expect(chunk).toBe(chunk.trim());
    }
    expect(chunks.join(" ").split(/\s+/)).toEqual(words);
  });

  it("hard-splits a single token longer than the paragraph limit", () => {
    const chunks = splitPassageIntoParagraphs("a".repeat(120), 50);
    expect(chunks).toEqual(["a".repeat(50), "a".repeat(50), "a".repeat(20)]);
  });

  it("detects language from script majority", () => {
    expect(detectPassageLanguage("यह एक हिंदी वाक्य है।")).toBe("hi");
    expect(detectPassageLanguage("This is an English sentence.")).toBe("en");
    expect(detectPassageLanguage("Hello दोस्त, let's read a book together.")).toBe("en");
    expect(detectPassageLanguage("नमस्ते hello")).toBe("hi");
    expect(detectPassageLanguage("123 ...")).toBe("hi");
  });

  it("detects every supported Indian script", () => {
    expect(detectPassageLanguage("একটি বড় গাছ ছিল।")).toBe("bn");
    expect(detectPassageLanguage("એક મોટું ઝાડ હતું.")).toBe("gu");
    expect(detectPassageLanguage("ಒಂದು ದೊಡ್ಡ ಮರವಿತ್ತು.")).toBe("kn");
    expect(detectPassageLanguage("ഒരു വലിയ മരം ഉണ്ടായിരുന്നു.")).toBe("ml");
    expect(detectPassageLanguage("ଏକ ବଡ଼ ଗଛ ଥିଲା।")).toBe("od");
    expect(detectPassageLanguage("ਇੱਕ ਵੱਡਾ ਰੁੱਖ ਸੀ।")).toBe("pa");
    expect(detectPassageLanguage("ஒரு பெரிய மரம் இருந்தது.")).toBe("ta");
    expect(detectPassageLanguage("ఒక పెద్ద చెట్టు ఉండేది.")).toBe("te");
  });

  it("estimates reading minutes with a minimum of one", () => {
    expect(estimatePassageMinutes(["short text"])).toBe(1);
    expect(estimatePassageMinutes([Array.from({ length: 360 }, () => "word").join(" ")])).toBe(2);
  });
});
