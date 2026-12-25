import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
import { narrateParagraph } from "@/features/listen/server/service";

const listenSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
  paragraphIndex: z.number().int().min(0).max(1000),
  style: z.enum(["formal", "conversational"]).optional(),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, listenSchema);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const result = await narrateParagraph(supabase, user.id, body);
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
