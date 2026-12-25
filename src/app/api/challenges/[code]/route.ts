import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { getChallenge } from "@/features/duels/server/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const user = await requireUser(request);
    const supabase = createAdminClient();
    const challenge = await getChallenge(supabase, user.id, code);
    return Response.json({ challenge });
  } catch (error) {
    return errorResponse(error);
  }
}
