import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt, QUIZ_QUESTION_COUNT, weekKeyAt } from "@/lib/game";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { QuizAttemptRow } from "@/types/database";
import { getProgressSummary, type ProgressSummary } from "@/features/progress/server/service";
import { resolvePassageForUser } from "@/features/reading/server/passages";
import {
  AttemptResponseError,
  scoreAttemptResponses,
  type QuizFeedbackItem,
  type StoredAttemptResponses,
} from "@/features/quiz/attempt";
import { toPublicQuestions, type PublicQuizQuestion } from "@/features/quiz/questions";
import { getOrCreateQuiz, loadQuizRow } from "@/features/quiz/server/quiz-bank";
import { grantQuizXp } from "@/features/rewards/server/grants";

export type { QuizFeedbackItem } from "@/features/quiz/attempt";
export type { StoredAttemptResponses } from "@/features/quiz/attempt";
export type { PublicQuizQuestion } from "@/features/quiz/questions";

export interface StartQuizResult {
  attemptId: string;
  quizId: string;
  passageId: string;
  language: Lang;
  title: string;
  questions: PublicQuizQuestion[];
  startedAt: string;
  quizCached: boolean;
}

export async function startQuizAttempt(
  supabase: SupabaseClient,
  userId: string,
  passageId: string,
  now: Date = new Date()
): Promise<StartQuizResult> {
  const passage = await resolvePassageForUser(supabase, userId, passageId);
  const quiz = await getOrCreateQuiz(supabase, userId, passage, now);

  const { data: existingData, error: existingError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", userId)
    .eq("quiz_id", quiz.id)
    .eq("status", "in_progress")
    .maybeSingle();
  throwDbError(existingError, "load active quiz attempt");

  let attempt = existingData as QuizAttemptRow | null;
  if (!attempt) {
    const { data: createdData, error: createError } = await supabase
      .from("quiz_attempts")
      .insert({
        user_id: userId,
        quiz_id: quiz.id,
        passage_id: passage.id,
        status: "in_progress",
      })
      .select("*")
      .single();

    if (isUniqueViolation(createError)) {
      const { data: retryData, error: retryError } = await supabase
        .from("quiz_attempts")
        .select("*")
        .eq("user_id", userId)
        .eq("quiz_id", quiz.id)
        .eq("status", "in_progress")
        .maybeSingle();
      throwDbError(retryError, "reload active quiz attempt");
      attempt = (retryData as QuizAttemptRow | null) ?? null;
    } else {
      throwDbError(createError, "create quiz attempt");
      attempt = (createdData as QuizAttemptRow | null) ?? null;
    }
  }

  if (!attempt) {
    throw new ApiError(500, "DATABASE_ERROR", "Quiz attempt shuru nahi ho paya.");
  }

  return {
    attemptId: attempt.id,
    quizId: quiz.id,
    passageId: passage.id,
    language: passage.lang,
    title: passage.title,
    questions: toPublicQuestions(quiz.questions),
    startedAt: attempt.started_at,
    quizCached: quiz.cached,
  };
}

export interface SubmitQuizResult {
  attemptId: string;
  quizId: string;
  passageId: string;
  score: number;
  totalQuestions: number;
  perfect: boolean;
  answers: (number | null)[];
  feedback: QuizFeedbackItem[];
  xpAwarded: number;
  xpAlreadyAwardedToday: boolean;
  alreadySubmitted: boolean;
  progress: ProgressSummary;
}

export async function submitQuizAttempt(
  supabase: SupabaseClient,
  userId: string,
  attemptId: string,
  answers: (number | null)[],
  now: Date = new Date()
): Promise<SubmitQuizResult> {
  if (answers.length !== QUIZ_QUESTION_COUNT) {
    throw new ApiError(400, "INVALID_ANSWERS", "Teeno sawalon ke jawab bhejo.");
  }
  if (!isUuid(attemptId)) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }

  const { data: attemptData, error: attemptError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("id", attemptId)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(attemptError, "load quiz attempt");
  if (!attemptData) {
    throw new ApiError(404, "ATTEMPT_NOT_FOUND", "Yeh quiz attempt nahi mila.");
  }
  const attempt = attemptData as QuizAttemptRow;
  const stored = (attempt.responses ?? {}) as StoredAttemptResponses;

  if (attempt.status === "completed") {
    const storedAnswers = Array.isArray(stored.answers) ? stored.answers : [];
    const storedFeedback = Array.isArray(stored.feedback) ? stored.feedback : [];
    const score = attempt.score ?? 0;
    return {
      attemptId: attempt.id,
      quizId: attempt.quiz_id,
      passageId: attempt.passage_id,
      score,
      totalQuestions: QUIZ_QUESTION_COUNT,
      perfect: score === QUIZ_QUESTION_COUNT,
      answers: storedAnswers,
      feedback: storedFeedback,
      xpAwarded: attempt.xp_awarded,
      xpAlreadyAwardedToday: false,
      alreadySubmitted: true,
      progress: await getProgressSummary(supabase, userId, now),
    };
  }

  const loaded = await loadQuizRow(supabase, attempt.quiz_id);
  if (!loaded) {
    throw new ApiError(500, "QUIZ_MISSING", "Quiz abhi available nahi hai.");
  }
  const questions = loaded.questions;
  if (!questions) {
    throw new ApiError(500, "QUIZ_INVALID", "Quiz abhi available nahi hai.");
  }

  let feedback: QuizFeedbackItem[];
  let score: number;
  try {
    const scored = scoreAttemptResponses(questions, answers, stored);
    feedback = scored.feedback;
    score = scored.score;
  } catch (error) {
    if (error instanceof AttemptResponseError) {
      if (error.reason === "missing") {
        throw new ApiError(400, "MISSING_ANSWER", "Har sawal ka jawab do.");
      }
      throw new ApiError(400, "INVALID_ANSWERS", "Kisi jawab ka option sahi nahi hai.");
    }
    throw error;
  }

  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const award = await grantQuizXp(supabase, {
    userId,
    passageId: attempt.passage_id,
    score,
    dayKey,
    weekKey,
    metadata: { attemptId: attempt.id },
  });

  const responses: StoredAttemptResponses = { ...stored, answers, feedback };
  const { error: updateError } = await supabase
    .from("quiz_attempts")
    .update({
      status: "completed",
      responses,
      score,
      xp_awarded: award.awarded,
      completed_at: now.toISOString(),
    })
    .eq("id", attemptId)
    .eq("user_id", userId);
  throwDbError(updateError, "complete quiz attempt");

  return {
    attemptId: attempt.id,
    quizId: attempt.quiz_id,
    passageId: attempt.passage_id,
    score,
    totalQuestions: QUIZ_QUESTION_COUNT,
    perfect: score === QUIZ_QUESTION_COUNT,
    answers,
    feedback,
    xpAwarded: award.awarded,
    xpAlreadyAwardedToday: award.duplicate,
    alreadySubmitted: false,
    progress: await getProgressSummary(supabase, userId, now),
  };
}
