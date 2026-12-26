import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { QUIZ_OPTION_COUNT, QUIZ_QUESTION_COUNT } from "@/lib/game";
import { submitChallenge } from "@/features/duels/server/service";

const paramsSchema = z.object({ code: z.string() });
const submitChallengeSchema = z.object({
  answers: z
    .array(z.number().int().min(0).max(QUIZ_OPTION_COUNT - 1))
    .length(QUIZ_QUESTION_COUNT),
});

export const POST = defineRoute(
  { auth: "profile", params: paramsSchema, body: submitChallengeSchema },
  async ({ supabase, user, profile, params, body }) => {
    const result = await submitChallenge(supabase, user.id, profile, params.code, body.answers);
    return { result };
  }
);
