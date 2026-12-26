import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { throwDbError } from "@/lib/supabase/errors";
import {
  buildLibraryCatalog,
  type AttemptInput,
  type CompletionInput,
  type LibraryCatalog,
} from "@/features/library/catalog";
import { listCustomPassages } from "./custom-passages";

const MAX_PROGRESS_ROWS = 1000;

/** Real book catalog + this user's reading/quiz/custom-passage progress. */
export async function getLibraryCatalog(
  supabase: SupabaseClient,
  userId: string
): Promise<LibraryCatalog> {
  const [completionsResult, attemptsResult, customPassages] = await Promise.all([
    supabase
      .from("passage_completions")
      .select("passage_id, completions, last_completed_at")
      .eq("user_id", userId),
    supabase
      .from("quiz_attempts")
      .select("passage_id, score, completed_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(MAX_PROGRESS_ROWS),
    listCustomPassages(supabase, userId),
  ]);

  throwDbError(completionsResult.error, "load passage completions");
  throwDbError(attemptsResult.error, "load quiz attempts");

  return buildLibraryCatalog({
    completions: (completionsResult.data ?? []) as CompletionInput[],
    attempts: (attemptsResult.data ?? []) as AttemptInput[],
    customPassages,
  });
}
