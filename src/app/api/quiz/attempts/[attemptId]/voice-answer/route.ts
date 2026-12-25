import { ApiError, errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { judgeVoiceAnswer } from "@/features/boss-battle/server/answer-judging";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const user = await requireUser(request);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "INVALID_FORM", "Audio form sahi nahi hai.");
    }

    const rawIndex = form.get("questionIndex");
    const questionIndex = Number(typeof rawIndex === "string" ? rawIndex : NaN);
    if (!Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= QUIZ_QUESTION_COUNT) {
      throw new ApiError(400, "INVALID_QUESTION", "Question index sahi nahi hai.");
    }

    const audio = form.get("audio");
    if (!audio || typeof audio === "string") {
      throw new ApiError(400, "MISSING_AUDIO", "Audio recording bhejo.");
    }
    if (audio.size === 0) {
      throw new ApiError(400, "EMPTY_AUDIO", "Recording khali hai — phir se record karo.");
    }
    if (audio.size > MAX_AUDIO_BYTES) {
      throw new ApiError(413, "AUDIO_TOO_LARGE", "Recording bahut badi hai — chhota jawab record karo.");
    }

    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await judgeVoiceAnswer(supabase, user.id, attemptId, questionIndex, {
      blob: audio,
      fileName: audio.name || `answer-${questionIndex}.wav`,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
