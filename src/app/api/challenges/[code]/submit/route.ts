import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { QUIZ_OPTION_COUNT, QUIZ_QUESTION_COUNT } from "@/lib/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitChallenge } from "@/features/duels/server/service";

const submitChallengeSchema = z.object({
  answers: z
    .array(z.number().int().min(0).max(QUIZ_OPTION_COUNT - 1))
    .length(QUIZ_QUESTION_COUNT),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const { user, body } = await requireUserAndBody(request, submitChallengeSchema);
    const supabase = createAdminClient();
    const result = await submitChallenge(supabase, user.id, code, body.answers);
    return Response.json({ result });
  } catch (error) {
    return errorResponse(error);
  }
}
