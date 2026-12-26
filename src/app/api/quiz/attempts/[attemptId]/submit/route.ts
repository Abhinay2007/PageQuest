import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { QUIZ_OPTION_COUNT, QUIZ_QUESTION_COUNT } from "@/lib/game";
import { submitQuizAttempt } from "@/features/boss-battle/server/service";

const paramsSchema = z.object({ attemptId: z.string() });
const submitSchema = z.object({
  answers: z
    .array(z.union([z.number().int().min(0).max(QUIZ_OPTION_COUNT - 1), z.null()]))
    .length(QUIZ_QUESTION_COUNT),
});

export const POST = defineRoute(
  { params: paramsSchema, body: submitSchema },
  async ({ supabase, user, params, body }) => {
    return submitQuizAttempt(supabase, user.id, params.attemptId, body.answers);
  }
);
