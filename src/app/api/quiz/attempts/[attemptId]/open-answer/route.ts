import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { judgeOpenAnswer } from "@/features/boss-battle/server/answer-judging";

const openAnswerSchema = z.object({
  questionIndex: z.number().int().min(0).max(QUIZ_QUESTION_COUNT - 1),
  answer: z.string().trim().min(1).max(1000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const { attemptId } = await context.params;
    const { user, body } = await requireUserAndBody(request, openAnswerSchema);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await judgeOpenAnswer(
      supabase,
      user.id,
      attemptId,
      body.questionIndex,
      body.answer
    );
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
