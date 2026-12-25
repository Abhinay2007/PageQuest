import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";

export function isUniqueViolation(error: PostgrestError | null | undefined): boolean {
  return error?.code === "23505";
}

/** Log a Supabase error safely and throw a generic API error. */
export function throwDbError(error: PostgrestError | null | undefined, context: string): void {
  if (!error) return;
  console.error(`[db] ${context}:`, error.code, error.message);
  throw new ApiError(500, "DATABASE_ERROR", "Data save nahi ho paya — thodi der baad try karo.");
}
