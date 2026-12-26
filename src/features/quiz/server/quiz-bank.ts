import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { getSarvamEnv } from "@/lib/env";
import { QUIZ_PROMPT_VERSION, generateQuiz, type QuizQuestion } from "@/lib/sarvam/quiz";
import { throwDbError } from "@/lib/supabase/errors";
import type { QuizBankRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import { parseStoredQuestions } from "@/features/quiz/questions";

export interface QuizSourcePassage {
  id: string;
  lang: Lang;
  paragraphs: string[];
}

export interface StoredQuiz {
  id: string;
  questions: QuizQuestion[];
  cached: boolean;
}

export async function getOrCreateQuiz(
  supabase: SupabaseClient,
  userId: string,
  passage: QuizSourcePassage,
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

export interface LoadedQuizRow {
  quiz: QuizBankRow;
  questions: QuizQuestion[] | null;
}

/** Load a quiz bank row with validated questions; callers own the missing/invalid error copy. */
export async function loadQuizRow(
  supabase: SupabaseClient,
  quizId: string
): Promise<LoadedQuizRow | null> {
  const { data, error } = await supabase
    .from("quiz_bank")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();
  throwDbError(error, "load quiz bank");
  if (!data) return null;
  const quiz = data as QuizBankRow;
  return { quiz, questions: parseStoredQuestions(quiz.questions) };
}
