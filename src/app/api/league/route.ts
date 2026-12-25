import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { getWeeklyLeague } from "@/features/league/server/service";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const league = await getWeeklyLeague(supabase, user.id);
    return Response.json(league);
  } catch (error) {
    return errorResponse(error);
  }
}
