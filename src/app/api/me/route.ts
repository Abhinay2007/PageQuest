import { errorResponse } from "@/lib/api/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/supabase/auth";
import { getProfilePayload } from "@/features/profile/server/service";

export async function GET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return Response.json({ authenticated: false, userId: null, profile: null });
    }

    const supabase = createAdminClient();
    const profile = await getProfilePayload(supabase, user.id);
    return Response.json({ authenticated: true, userId: user.id, profile });
  } catch (error) {
    return errorResponse(error);
  }
}
