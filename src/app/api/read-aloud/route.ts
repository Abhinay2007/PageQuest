import { ApiError, errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { evaluateReadAloud } from "@/features/voice/server/read-aloud";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "INVALID_FORM", "Audio form sahi nahi hai.");
    }

    const passageId = form.get("passageId");
    if (typeof passageId !== "string" || !passageId.trim()) {
      throw new ApiError(400, "MISSING_PASSAGE", "Passage ID bhejo.");
    }
    const paragraphIndex = Number(
      typeof form.get("paragraphIndex") === "string" ? form.get("paragraphIndex") : NaN
    );
    if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) {
      throw new ApiError(400, "INVALID_PARAGRAPH", "Paragraph index sahi nahi hai.");
    }
    const audio = form.get("audio");
    if (!audio || typeof audio === "string") {
      throw new ApiError(400, "MISSING_AUDIO", "Audio recording bhejo.");
    }
    if (audio.size === 0) {
      throw new ApiError(400, "EMPTY_AUDIO", "Recording khali hai — phir se record karo.");
    }
    if (audio.size > MAX_AUDIO_BYTES) {
      throw new ApiError(413, "AUDIO_TOO_LARGE", "Recording bahut badi hai.");
    }

    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await evaluateReadAloud(supabase, user.id, {
      passageId: passageId.trim(),
      paragraphIndex,
      audio,
      fileName: audio.name || `read-aloud-${paragraphIndex}.wav`,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
