import { withRouteErrors } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/supabase/auth";
import { getProfilePayload } from "@/features/profile/server/service";

export const GET = withRouteErrors(async (request) => {
  const user = await getUserFromRequest(request);
  if (!user) {
    return Response.json(
      { authenticated: false, userId: null, profile: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const supabase = createAdminClient();
  const profile = await getProfilePayload(supabase, user.id);
  return Response.json(
    { authenticated: true, userId: user.id, profile },
    { headers: { "Cache-Control": "no-store" } }
  );
});
