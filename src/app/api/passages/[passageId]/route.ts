import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { resolvePassageForUser } from "@/features/reading/server/passages";

export async function GET(
  request: Request,
  context: { params: Promise<{ passageId: string }> }
) {
  try {
    const { passageId } = await context.params;
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const passage = await resolvePassageForUser(supabase, user.id, passageId);
    return Response.json({ passage });
  } catch (error) {
    return errorResponse(error);
  }
}
