import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { explainWord } from "@/features/vocabulary/server/service";

const wordSchema = z.object({
  word: z.string().trim().min(1).max(120),
  passageId: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, wordSchema);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await explainWord(supabase, user.id, body);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
