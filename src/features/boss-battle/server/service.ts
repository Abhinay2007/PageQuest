import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { dayKeyAt, QUIZ_QUESTION_COUNT, quizXpAward, weekKeyAt } from "@/lib/game";
import { getSarvamEnv } from "@/lib/env";
import {
  generateQuiz,
  QUIZ_PROMPT_VERSION,
  quizQuestionSchema,
  type QuizQuestion,
} from "@/lib/sarvam/quiz";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
import { isUuid } from "@/lib/utils/uuid";
import type { QuizAttemptRow, QuizBankRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { requireProfile } from "@/features/profile/server/store";
import {
  awardXp,
  getProgressSummary,
  type ProgressSummary,
} from "@/features/progress/server/service";
import { resolvePassageForUser, type ResolvedPassage } from "@/features/reading/server/passages";
import type { QuizFeedbackItem } from "@/features/boss-battle/scoring";

export type { QuizFeedbackItem } from "@/features/boss-battle/scoring";

export interface StoredQuiz {
  id: string;
  questions: QuizQuestion[];
  cached: boolean;
}

export function parseStoredQuestions(value: unknown): QuizQuestion[] | null {
  if (!Array.isArray(value)) return null;
  const results: QuizQuestion[] = [];
  for (const item of value) {
    const parsed = quizQuestionSchema.safeParse(item);
    if (!parsed.success) return null;
    results.push(parsed.data);
  }
  if (results.length !== QUIZ_QUESTION_COUNT) return null;
  return results;
}

async function getOrCreateQuiz(
  supabase: SupabaseClient,
  userId: string,
  passage: ResolvedPassage,
  now: Date
): Promise<StoredQuiz> {
  const { data: cachedData, error: cachedError } = await supabase
    .from("quiz_bank")
    .select("*")
    .eq("passage_id", passage.id)
    .eq("language", passage.lang)
    .eq("prompt_version", QUIZ_PROMPT_VERSION)
    .maybeSingle();
  throwDbError(cachedError, "load quiz bank");

  if (cachedData) {
    const row = cachedData as QuizBankRow;
    const questions = parseStoredQuestions(row.questions);
    if (questions) {
      return { id: row.id, questions, cached: true };
    }
    console.error("[quiz] cached quiz failed validation; regenerating", row.id);
  }

  await consumeAiQuota(supabase, userId, "quiz_generate", { now });
  const generated = await generateQuiz(passage.paragraphs.join("\n\n"), passage.lang);
  const env = getSarvamEnv();

  const { data: savedData, error: saveError } = await supabase
    .from("quiz_bank")
    .upsert(
      {
        passage_id: passage.id,
        language: passage.lang,
        prompt_version: QUIZ_PROMPT_VERSION,
        model: env.SARVAM_LLM_MODEL,
        questions: generated.questions,
      },
      { onConflict: "passage_id,language,prompt_version" }
    )
    .select("*")
    .single();
  throwDbError(saveError, "save quiz bank");
  if (!savedData) {
    throw new ApiError(500, "DATABASE_ERROR", "Quiz save nahi ho paya.");
  }

  return {
    id: (savedData as QuizBankRow).id,
    questions: generated.questions,
    cached: false,
  };
}

export interface PublicQuizQuestion {
  index: number;
  question: string;
  options: string[];
}

export interface StartQuizResult {
  attemptId: string;
  quizId: string;
  passageId: string;
  language: "hi" | "en";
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
  await requireProfile(supabase, userId);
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
    questions: quiz.questions.map((question, index) => ({
      index,
      question: question.question,
      options: question.options,
    })),
    startedAt: attempt.started_at,
    quizCached: quiz.cached,
  };
}

export interface StoredOpenAnswer {
  answer: string;
  correct: boolean;
  confidence: number;
}

export interface StoredAttemptResponses {
  answers?: (number | null)[];
  feedback?: QuizFeedbackItem[];
  openAnswers?: Record<string, StoredOpenAnswer>;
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

  const { data: quizData, error: quizError } = await supabase
    .from("quiz_bank")
    .select("*")
    .eq("id", attempt.quiz_id)
    .maybeSingle();
  throwDbError(quizError, "load quiz for attempt");
  if (!quizData) {
    throw new ApiError(500, "QUIZ_MISSING", "Quiz abhi available nahi hai.");
  }
  const questions = parseStoredQuestions((quizData as QuizBankRow).questions);
  if (!questions) {
    throw new ApiError(500, "QUIZ_INVALID", "Quiz abhi available nahi hai.");
  }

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

  const openAnswers = stored.openAnswers ?? {};
  const feedback: QuizFeedbackItem[] = questions.map((question, index) => {
    const selected = answers[index];
    if (selected !== null) {
      if (!Number.isInteger(selected) || selected < 0 || selected >= question.options.length) {
        throw new ApiError(400, "INVALID_ANSWERS", "Kisi jawab ka option sahi nahi hai.");
      }
      return {
        index,
        selectedIndex: selected,
        correctIndex: question.correctIndex,
        correct: selected === question.correctIndex,
        explanation: question.explanation,
      };
    }
    const open = openAnswers[String(index)];
    if (!open) {
      throw new ApiError(400, "MISSING_ANSWER", "Har sawal ka jawab do.");
    }
    return {
      index,
      selectedIndex: null,
      correctIndex: question.correctIndex,
      correct: Boolean(open.correct),
      explanation: question.explanation,
    };
  });
  const score = feedback.filter((item) => item.correct).length;

  const dayKey = dayKeyAt(now);
  const weekKey = weekKeyAt(now);
  const requestedPoints = quizXpAward(score);
  const award =
    requestedPoints > 0
      ? await awardXp(supabase, {
          userId,
          kind: "quiz",
          points: requestedPoints,
          passageId: attempt.passage_id,
          dayKey,
          weekKey,
          refKey: `quiz:${attempt.passage_id}:${dayKey}`,
          metadata: { attemptId: attempt.id, score },
        })
      : { awarded: 0, duplicate: false };

  const responses: StoredAttemptResponses = { answers, feedback, openAnswers };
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
