import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { startQuizAttempt } from "@/features/boss-battle/server/service";

const startQuizSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, startQuizSchema);
    const supabase = createAdminClient();
    const result = await startQuizAttempt(supabase, user.id, body.passageId);
    return Response.json(result, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
