import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { finishPassage } from "@/features/reading/server/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ passageId: string }> }
) {
  try {
    const { passageId } = await context.params;
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await finishPassage(supabase, user.id, passageId);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
