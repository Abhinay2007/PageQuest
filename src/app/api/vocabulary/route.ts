import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { listWords } from "@/features/vocabulary/server/service";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const words = await listWords(supabase, user.id);
    return Response.json({ words });
  } catch (error) {
    return errorResponse(error);
  }
}
