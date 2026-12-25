import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { speakText } from "@/features/listen/server/service";

const pronounceSchema = z.object({
  text: z.string().trim().min(1).max(200),
  languageCode: z.string().trim().min(2).max(10).optional(),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, pronounceSchema);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await speakText(supabase, user.id, body);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
