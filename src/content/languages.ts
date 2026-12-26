/**
 * Canonical language catalog for PageQuest.
 *
 * The 11 languages below are the intersection supported by the Sarvam models
 * PageQuest uses: Bulbul v4 Flash (TTS), Mayura / Sarvam Translate,
 * 105B (chat), Saaras v4 (STT) and Prism. Every BCP-47 code and TTS speaker
 * was live-tested on Dec 25, 2026 (see docs/PLAN.md).
 *
 * Codes are the compact app language keys (also used in the database and API);
 * `bcp47` is the exact language code sent to Sarvam APIs.
 */
export const LANG_CODES = ["hi", "en", "bn", "gu", "kn", "ml", "mr", "od", "pa", "ta", "te"] as const;

export type Lang = (typeof LANG_CODES)[number];

export const DEFAULT_LANG: Lang = "hi";

export const SARVAM_LANGUAGE_CODES = [
  "hi-IN",
  "en-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
] as const;

export type SarvamLanguageCode = (typeof SARVAM_LANGUAGE_CODES)[number];

export interface LanguageInfo {
  code: Lang;
  englishName: string;
  nativeName: string;
  bcp47: SarvamLanguageCode;
  /** Bulbul v4 Flash persona voice used for narration in this language. */
  speaker: string;
  /** Script name used in LLM prompts. */
  script: string;
}

export const LANGUAGES: readonly LanguageInfo[] = [
  {
    code: "hi",
    englishName: "Hindi",
    nativeName: "हिंदी",
    bcp47: "hi-IN",
    speaker: "aparna_hi_customer",
    script: "Devanagari",
  },
  {
    code: "en",
    englishName: "English",
    nativeName: "English",
    bcp47: "en-IN",
    speaker: "simran_en_narration",
    script: "Latin",
  },
  {
    code: "bn",
    englishName: "Bengali",
    nativeName: "বাংলা",
    bcp47: "bn-IN",
    speaker: "roopa_bn_conversational",
    script: "Bengali",
  },
  {
    code: "gu",
    englishName: "Gujarati",
    nativeName: "ગુજરાતી",
    bcp47: "gu-IN",
    speaker: "pooja_gu_conversational",
    script: "Gujarati",
  },
  {
    code: "kn",
    englishName: "Kannada",
    nativeName: "ಕನ್ನಡ",
    bcp47: "kn-IN",
    speaker: "chaitra_kn_narration",
    script: "Kannada",
  },
  {
    code: "ml",
    englishName: "Malayalam",
    nativeName: "മലയാളം",
    bcp47: "ml-IN",
    speaker: "sreejith_ml_customer",
    script: "Malayalam",
  },
  {
    code: "mr",
    englishName: "Marathi",
    nativeName: "मराठी",
    bcp47: "mr-IN",
    speaker: "mrunal_mr_narration",
    script: "Devanagari",
  },
  {
    code: "od",
    englishName: "Odia",
    nativeName: "ଓଡ଼ିଆ",
    bcp47: "od-IN",
    speaker: "ipsita_or_customer",
    script: "Odia",
  },
  {
    code: "pa",
    englishName: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    bcp47: "pa-IN",
    speaker: "harpreet_pa_narration",
    script: "Gurmukhi",
  },
  {
    code: "ta",
    englishName: "Tamil",
    nativeName: "தமிழ்",
    bcp47: "ta-IN",
    speaker: "gokul_ta_narration",
    script: "Tamil",
  },
  {
    code: "te",
    englishName: "Telugu",
    nativeName: "తెలుగు",
    bcp47: "te-IN",
    speaker: "kavitha_te_narration",
    script: "Telugu",
  },
];

const LANGUAGE_BY_CODE = Object.fromEntries(
  LANGUAGES.map((language) => [language.code, language])
) as Record<Lang, LanguageInfo>;

const LANG_BY_BCP47 = new Map<string, Lang>(
  LANGUAGES.map((language) => [language.bcp47.toLowerCase(), language.code])
);

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANG_CODES as readonly string[]).includes(value);
}

export function languageInfo(lang: Lang): LanguageInfo {
  return LANGUAGE_BY_CODE[lang];
}

export function languageName(lang: Lang): string {
  return languageInfo(lang).englishName;
}

export function languageNativeName(lang: Lang): string {
  return languageInfo(lang).nativeName;
}

/** Exact BCP-47 code accepted by Sarvam APIs for this language. */
export function langToSarvamCode(lang: Lang): SarvamLanguageCode {
  return languageInfo(lang).bcp47;
}

/** Reverse-map a Sarvam BCP-47 language code (e.g. STT response) to an app language. */
export function sarvamCodeToLang(code: string | null | undefined): Lang | null {
  if (!code) return null;
  return LANG_BY_BCP47.get(code.trim().toLowerCase()) ?? null;
}

/** Default Bulbul v4 Flash speaker for a language. */
export function languageSpeaker(lang: Lang): string {
  return languageInfo(lang).speaker;
}

/**
 * Human-readable language name for LLM prompts, including the script the
 * model must write in (e.g. "Marathi (Devanagari script)").
 */
export function languagePromptName(lang: Lang): string {
  const info = languageInfo(lang);
  if (info.code === "en") return "English";
  return `${info.englishName} (${info.script} script)`;
}
