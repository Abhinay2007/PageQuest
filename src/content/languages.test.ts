import { describe, expect, it } from "vitest";
import { PASSAGES } from "./passages";
import {
  LANG_CODES,
  LANGUAGES,
  SARVAM_LANGUAGE_CODES,
  isLang,
  langToSarvamCode,
  languageInfo,
  languagePromptName,
  languageSpeaker,
  sarvamCodeToLang,
} from "./languages";

describe("language catalog", () => {
  it("lists all 11 Sarvam-supported languages with unique codes and speakers", () => {
    expect(LANGUAGES).toHaveLength(11);
    expect(LANGUAGES.map((language) => language.code)).toEqual([...LANG_CODES]);
    expect(new Set(LANGUAGES.map((language) => language.code)).size).toBe(11);
    expect(new Set(LANGUAGES.map((language) => language.bcp47)).size).toBe(11);
    expect(LANG_CODES).toContain("hi");
    expect(LANG_CODES).toContain("en");

    for (const language of LANGUAGES) {
      expect(SARVAM_LANGUAGE_CODES).toContain(language.bcp47);
      expect(language.speaker).toMatch(
        /^[a-z0-9]+_(hi|en|bn|gu|kn|ml|mr|or|pa|ta|te)_[a-z0-9_]+$/
      );
      expect(language.nativeName.length).toBeGreaterThan(0);
    }
  });

  it("maps app language codes to Sarvam BCP-47 codes and back", () => {
    expect(langToSarvamCode("hi")).toBe("hi-IN");
    expect(langToSarvamCode("od")).toBe("od-IN");
    expect(sarvamCodeToLang("od-IN")).toBe("od");
    expect(sarvamCodeToLang("BN-in")).toBe("bn");
    expect(sarvamCodeToLang("fr-FR")).toBeNull();
    expect(sarvamCodeToLang(null)).toBeNull();
  });

  it("validates app language codes", () => {
    expect(isLang("ta")).toBe(true);
    expect(isLang("fr")).toBe(false);
    expect(isLang(null)).toBe(false);
  });

  it("provides per-language speakers and prompt names", () => {
    expect(languageSpeaker("od")).toBe("ipsita_or_customer");
    expect(languageSpeaker("ml")).toBe("sreejith_ml_customer");
    expect(languageInfo("pa").script).toBe("Gurmukhi");
    expect(languagePromptName("hi")).toBe("Hindi (Devanagari script)");
    expect(languagePromptName("en")).toBe("English");
    expect(languagePromptName("mr")).toBe("Marathi (Devanagari script)");
  });

  it("has curated passage coverage for every supported language", () => {
    const covered = new Set(PASSAGES.map((passage) => passage.lang));
    for (const code of LANG_CODES) {
      expect(covered.has(code)).toBe(true);
    }
  });
});
