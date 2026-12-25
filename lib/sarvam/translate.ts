const TRANSLATE_URL = "https://api.sarvam.ai/translate";

/**
 * Sarvam Translate (verified from Sarvam docs).
 * POST /translate with model "sarvam-translate:v1" (formal, 2,000 chars/request).
 * Without `model` the same endpoint defaults to Mayura — we always set it explicitly.
 * Response: { translated_text, source_language_code }
 */
export async function translateText(
  text: string,
  sourceLanguageCode = "en-IN",
  targetLanguageCode = "hi-IN"
): Promise<string> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("NO_API_KEY");
  const clipped = text.slice(0, 2000);
  const res = await fetch(TRANSLATE_URL, {
    method: "POST",
    headers: {
      "api-subscription-key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: clipped,
      source_language_code: sourceLanguageCode,
      target_language_code: targetLanguageCode,
      model: "sarvam-translate:v1",
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`TRANSLATE_FAILED_${res.status}`);
  const data = (await res.json()) as { translated_text?: string };
  if (!data.translated_text) throw new Error("TRANSLATE_EMPTY");
  return data.translated_text;
}
