import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import { judgeOpenAnswer } from "@/features/boss-battle/server/answer-judging";

const paramsSchema = z.object({ attemptId: z.string() });
const openAnswerSchema = z.object({
  questionIndex: z.number().int().min(0).max(QUIZ_QUESTION_COUNT - 1),
  answer: z.string().trim().min(1).max(1000),
});

export const POST = defineRoute(
  { auth: "profile", params: paramsSchema, body: openAnswerSchema },
  async ({ supabase, user, params, body }) => {
    return judgeOpenAnswer(
      supabase,
      user.id,
      params.attemptId,
      body.questionIndex,
      body.answer
    );
  }
);
