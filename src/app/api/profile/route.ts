import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUserAndBody } from "@/lib/api/request";
import { AVATAR_IDS, DISPLAY_NAME_MAX_LENGTH } from "@/lib/game";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveProfile } from "@/features/profile/server/service";

const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Naam likho.")
    .max(DISPLAY_NAME_MAX_LENGTH, `Naam ${DISPLAY_NAME_MAX_LENGTH} akshar se chhota rakho.`)
    .regex(/^[\p{L}\p{N} ._'-]+$/u, "Naam me sirf akshar, number aur normal space use karo."),
  avatar: z.enum(AVATAR_IDS),
});

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, profileSchema);
    const supabase = createAdminClient();
    const profile = await saveProfile(supabase, user.id, {
      displayName: body.displayName,
      avatar: body.avatar,
    });
    return Response.json({ profile });
  } catch (error) {
    return errorResponse(error);
  }
}
