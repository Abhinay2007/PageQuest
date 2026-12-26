import { z } from "zod";
import { SARVAM_LANGUAGE_CODES } from "@/content/languages";
import { defineRoute } from "@/lib/api/route";
import { speakText } from "@/features/listen/server/service";

const pronounceSchema = z.object({
  text: z.string().trim().min(1).max(200),
  languageCode: z.enum(SARVAM_LANGUAGE_CODES).optional(),
});

export const POST = defineRoute(
  { auth: "profile", body: pronounceSchema },
  async ({ supabase, user, body }) => {
    return speakText(supabase, user.id, body);
  }
);
