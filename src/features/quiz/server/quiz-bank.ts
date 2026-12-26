import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/content/passages";
import { ApiError } from "@/lib/api/errors";
import { getSarvamEnv } from "@/lib/env";
import { singleflight } from "@/lib/cache/singleflight";
import { QUIZ_PROMPT_VERSION, generateQuiz, type QuizQuestion } from "@/lib/sarvam/quiz";
import { isUniqueViolation, throwDbError } from "@/lib/supabase/errors";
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

interface LoadedStoredQuiz {
  row: QuizBankRow;
  questions: QuizQuestion[] | null;
}

async function loadStoredQuizRow(
  supabase: SupabaseClient,
  passage: QuizSourcePassage
): Promise<LoadedStoredQuiz | null> {
  const { data, error } = await supabase
    .from("quiz_bank")
    .select("*")
    .eq("passage_id", passage.id)
    .eq("language", passage.lang)
    .eq("prompt_version", QUIZ_PROMPT_VERSION)
    .maybeSingle();
  throwDbError(error, "load quiz bank");
  if (!data) return null;
  const row = data as QuizBankRow;
  return { row, questions: parseStoredQuestions(row.questions) };
}

async function saveGeneratedQuiz(
  supabase: SupabaseClient,
  passage: QuizSourcePassage,
  existing: LoadedStoredQuiz | null,
  input: { model: string; questions: QuizQuestion[] },
  now: Date
): Promise<StoredQuiz> {
  const payload = {
    passage_id: passage.id,
    language: passage.lang,
    prompt_version: QUIZ_PROMPT_VERSION,
    model: input.model,
    questions: input.questions,
    created_at: now.toISOString(),
  };

  if (existing) {
    // Replace an invalid cached row only if it has not already been replaced
    // by another server process. Changing created_at makes the update
    // conditional on the exact stale row we loaded.
    const { data: replaced, error: replaceError } = await supabase
      .from("quiz_bank")
      .update(payload)
      .eq("id", existing.row.id)
      .eq("created_at", existing.row.created_at)
      .select("*")
      .maybeSingle();
    throwDbError(replaceError, "replace invalid quiz bank row");
    if (replaced) {
      const row = replaced as QuizBankRow;
      return { id: row.id, questions: input.questions, cached: false };
    }
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("quiz_bank")
      .insert(payload)
      .select("*")
      .single();
    if (!insertError && inserted) {
      const row = inserted as QuizBankRow;
      return { id: row.id, questions: input.questions, cached: false };
    }
    if (!insertError) {
      throw new ApiError(500, "DATABASE_ERROR", "Quiz save nahi ho paya.");
    }
    if (!isUniqueViolation(insertError)) {
      throwDbError(insertError, "save quiz bank");
    }
  }

  // Another request won the write race. Return its valid real quiz; only if
  // that row is also invalid do we fail rather than silently returning a quiz
  // that is not persisted for this passage.
  const winner = await loadStoredQuizRow(supabase, passage);
  if (winner?.questions) {
    return { id: winner.row.id, questions: winner.questions, cached: true };
  }
  throw new ApiError(500, "DATABASE_ERROR", "Quiz save nahi ho paya — thodi der baad try karo.");
}

export async function getOrCreateQuiz(
  supabase: SupabaseClient,
  userId: string,
  passage: QuizSourcePassage,
  now: Date
): Promise<StoredQuiz> {
  const initial = await loadStoredQuizRow(supabase, passage);
  if (initial?.questions) {
    return { id: initial.row.id, questions: initial.questions, cached: true };
  }

  return singleflight(
    `quiz:${passage.id}:${passage.lang}:${QUIZ_PROMPT_VERSION}`,
    async () => {
      // Recheck inside the singleflight so concurrent callers share one real
      // Sarvam generation and only cached requests skip quota.
      const current = await loadStoredQuizRow(supabase, passage);
      if (current?.questions) {
        return { id: current.row.id, questions: current.questions, cached: true };
      }
      if (current) {
        console.error("[quiz] cached quiz failed validation; regenerating", current.row.id);
      }

      await consumeAiQuota(supabase, userId, "quiz_generate", { now });
      const generated = await generateQuiz(passage.paragraphs.join("\n\n"), passage.lang);
      const env = getSarvamEnv();

      return saveGeneratedQuiz(
        supabase,
        passage,
        current,
        { model: env.SARVAM_LLM_MODEL, questions: generated.questions },
        now
      );
    }
  );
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
