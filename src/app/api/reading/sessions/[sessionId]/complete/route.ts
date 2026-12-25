import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { completeReadingSession } from "@/features/reading/server/service";

const completeSchema = z.object({
  activeSeconds: z.number().int().min(0).max(86_400),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const { user, body } = await requireUserAndBody(request, completeSchema);
    const supabase = createAdminClient();
    const result = await completeReadingSession(
      supabase,
      user.id,
      sessionId,
      body.activeSeconds
    );
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
