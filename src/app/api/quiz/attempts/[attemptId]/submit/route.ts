import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { QUIZ_OPTION_COUNT, QUIZ_QUESTION_COUNT } from "@/lib/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitQuizAttempt } from "@/features/boss-battle/server/service";

const submitSchema = z.object({
  answers: z
    .array(z.union([z.number().int().min(0).max(QUIZ_OPTION_COUNT - 1), z.null()]))
    .length(QUIZ_QUESTION_COUNT),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const { user, body } = await requireUserAndBody(request, submitSchema);
    const supabase = createAdminClient();
    const result = await submitQuizAttempt(supabase, user.id, attemptId, body.answers);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
