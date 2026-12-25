const TTS_URL = "https://api.sarvam.ai/text-to-speech";

/**
 * Bulbul v4 Flash TTS (verified from Sarvam docs).
 * REST limit: 2,500 chars per request — callers pass one paragraph at a time.
 * Response: { audios: ["<base64>", ...] } — join for the full WAV audio.
 */
export async function synthesizeSpeech(text: string, languageCode = "hi-IN"): Promise<string> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("NO_API_KEY");
  const res = await fetch(TTS_URL, {
    method: "POST",
    headers: {
      "api-subscription-key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      language_code: languageCode,
      model: "bulbul:v4-flash",
      speaker: process.env.SARVAM_TTS_SPEAKER || "aparna_hi_customer",
      pace: 1.0,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`TTS_FAILED_${res.status}`);
  const data = (await res.json()) as { audios?: string[] };
  const joined = (data.audios ?? []).join("");
  if (!joined) throw new Error("TTS_EMPTY");
  return joined;
}
