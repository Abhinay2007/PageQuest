import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { deleteWord } from "@/features/vocabulary/server/service";

const paramsSchema = z.object({ wordId: z.string() });

export const DELETE = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ supabase, user, params }) => {
    await deleteWord(supabase, user.id, params.wordId);
    return { ok: true };
  }
);
