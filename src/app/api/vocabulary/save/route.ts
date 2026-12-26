import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { WORD_MAX_CHARS } from "@/features/vocabulary/constants";
import { saveWord } from "@/features/vocabulary/server/service";

const wordSchema = z.object({
  word: z.string().trim().min(1).max(WORD_MAX_CHARS),
  passageId: z.string().trim().min(1).max(120),
});

export const POST = defineRoute(
  { auth: "profile", body: wordSchema, status: 201 },
  async ({ supabase, user, body }) => {
    return saveWord(supabase, user.id, body);
  }
);
