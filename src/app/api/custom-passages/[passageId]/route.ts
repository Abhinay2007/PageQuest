import { errorResponse } from "@/lib/api/errors";
import { requireUser } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteCustomPassage } from "@/features/library/server/custom-passages";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ passageId: string }> }
) {
  try {
    const { passageId } = await context.params;
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await deleteCustomPassage(supabase, user.id, passageId);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
