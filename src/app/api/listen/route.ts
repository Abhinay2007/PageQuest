import { z } from "zod";
import { LANG_CODES } from "@/content/languages";
import { defineRoute } from "@/lib/api/route";
import { narrateParagraph } from "@/features/listen/server/service";

const listenSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
  paragraphIndex: z.number().int().min(0).max(1000),
  style: z.enum(["formal", "conversational"]).optional(),
  targetLang: z.enum(LANG_CODES).optional(),
});

export const POST = defineRoute(
  { auth: "profile", body: listenSchema },
  async ({ supabase, user, body }) => {
    return narrateParagraph(supabase, user.id, body);
  }
);
