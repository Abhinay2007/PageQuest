import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { claimDailyQuests } from "@/features/quests/server/service";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await claimDailyQuests(supabase, user.id);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
