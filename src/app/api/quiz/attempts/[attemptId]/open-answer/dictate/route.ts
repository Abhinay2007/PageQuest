import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { defineRoute } from "@/lib/api/route";
import { formInteger, parseFormData, requireAudioUpload } from "@/lib/api/request";
import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import { dictateOpenAnswer } from "@/features/boss-battle/server/answer-judging";

const paramsSchema = z.object({ attemptId: z.string() });

export const POST = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ request, supabase, user, params }) => {
    const form = await parseFormData(request);
    const questionIndex = formInteger(form, "questionIndex");
    if (
      questionIndex === null ||
      questionIndex < 0 ||
      questionIndex >= QUIZ_QUESTION_COUNT
    ) {
      throw new ApiError(400, "INVALID_QUESTION", "Question index sahi nahi hai.");
    }
    const audio = requireAudioUpload(form, {
      tooLargeMessage: "Recording bahut badi hai — chhota jawab record karo.",
      defaultFileName: `dictate-${questionIndex}.wav`,
    });
    return dictateOpenAnswer(
      supabase,
      user.id,
      params.attemptId,
      questionIndex,
      audio
    );
  }
);
