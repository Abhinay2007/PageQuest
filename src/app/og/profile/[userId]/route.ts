import { ApiError, errorResponse } from "@/lib/api/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/utils/uuid";
import { getProfilePayload } from "@/features/profile/server/service";
import { renderProfileCard } from "@/features/share/cards";

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await context.params;
    if (!isUuid(userId)) {
      throw new ApiError(404, "PROFILE_NOT_FOUND", "Yeh profile nahi mila.");
    }
    const supabase = createAdminClient();
    const profile = await getProfilePayload(supabase, userId);
    if (!profile) {
      throw new ApiError(404, "PROFILE_NOT_FOUND", "Yeh profile nahi mila.");
    }
    return await renderProfileCard(profile);
  } catch (error) {
    return errorResponse(error);
  }
}
