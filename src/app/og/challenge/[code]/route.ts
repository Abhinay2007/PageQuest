import { errorResponse } from "@/lib/api/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { getChallenge } from "@/features/duels/server/service";
import { renderChallengeCard } from "@/features/share/cards";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const supabase = createAdminClient();
    const challenge = await getChallenge(supabase, null, code);
    return await renderChallengeCard(challenge);
  } catch (error) {
    return errorResponse(error);
  }
}
