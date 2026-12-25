import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { createChallenge } from "@/features/duels/server/service";

const createChallengeSchema = z.object({
  attemptId: z.string().trim().min(1).max(64),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, createChallengeSchema);
    const supabase = createAdminClient();
    const challenge = await createChallenge(supabase, user.id, body);
    return Response.json({ challenge }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
