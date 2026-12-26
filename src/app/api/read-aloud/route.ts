import { ApiError } from "@/lib/api/errors";
import { defineRoute } from "@/lib/api/route";
import { formInteger, formString, parseFormData, requireAudioUpload } from "@/lib/api/request";
import { evaluateReadAloud } from "@/features/voice/server/read-aloud";

export const POST = defineRoute({ auth: "profile" }, async ({ request, supabase, user }) => {
  const form = await parseFormData(request);
  const passageId = formString(form, "passageId");
  if (!passageId || !passageId.trim()) {
    throw new ApiError(400, "MISSING_PASSAGE", "Passage ID bhejo.");
  }
  const paragraphIndex = formInteger(form, "paragraphIndex");
  if (paragraphIndex === null || paragraphIndex < 0) {
    throw new ApiError(400, "INVALID_PARAGRAPH", "Paragraph index sahi nahi hai.");
  }
  const audio = requireAudioUpload(form, {
    tooLargeMessage: "Recording bahut badi hai.",
    defaultFileName: `read-aloud-${paragraphIndex}.wav`,
  });
  return evaluateReadAloud(supabase, user.id, {
    passageId: passageId.trim(),
    paragraphIndex,
    audio: audio.blob,
    fileName: audio.fileName,
  });
});
