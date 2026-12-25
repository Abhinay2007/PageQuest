import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { transcribeAudio } from "@/lib/sarvam/saaras";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { requireProfile } from "@/features/profile/server/store";
import { resolvePassageForUser } from "@/features/reading/server/passages";
import { scoreReadAloud, type ReadAloudScore } from "@/features/voice/score";

export { scoreReadAloud, type ReadAloudScore } from "@/features/voice/score";

export async function evaluateReadAloud(
  supabase: SupabaseClient,
  userId: string,
  input: { passageId: string; paragraphIndex: number; audio: Blob; fileName: string },
  now: Date = new Date()
): Promise<ReadAloudScore & { passageId: string; paragraphIndex: number }> {
  await requireProfile(supabase, userId);
  const passage = await resolvePassageForUser(supabase, userId, input.passageId);
  const targetText = passage.paragraphs[input.paragraphIndex];
  if (!targetText) {
    throw new ApiError(404, "PARAGRAPH_NOT_FOUND", "Yeh paragraph nahi mila.");
  }

  await consumeAiQuota(supabase, userId, "speech", { now });
  const transcription = await transcribeAudio(input.audio, {
    fileName: input.fileName,
    mode: "transcribe",
    languageCode: passage.lang === "hi" ? "hi-IN" : "en-IN",
  });

  const score = scoreReadAloud(targetText, transcription.transcript);
  return { passageId: passage.id, paragraphIndex: input.paragraphIndex, ...score };
}
