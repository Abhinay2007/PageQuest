import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { AVATAR_IDS, DISPLAY_NAME_MAX_LENGTH } from "@/lib/game";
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

export const POST = defineRoute({ body: profileSchema }, async ({ supabase, user, body }) => {
  const profile = await saveProfile(supabase, user.id, {
    displayName: body.displayName,
    avatar: body.avatar,
  });
  return { profile };
});
