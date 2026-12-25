import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { startReadingSession } from "@/features/reading/server/service";

const startSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, startSchema);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const session = await startReadingSession(supabase, user.id, body.passageId);
    return Response.json(session, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
