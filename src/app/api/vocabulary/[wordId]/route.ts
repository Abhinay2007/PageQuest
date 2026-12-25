import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { deleteWord } from "@/features/vocabulary/server/service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ wordId: string }> }
) {
  try {
    const { wordId } = await context.params;
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    await deleteWord(supabase, user.id, wordId);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
