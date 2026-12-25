import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { getDailyQuests } from "@/features/quests/server/service";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await getDailyQuests(supabase, user.id);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
