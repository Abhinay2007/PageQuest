import { z } from "zod";
import { LANG_CODES } from "@/content/languages";
import { defineRoute } from "@/lib/api/route";
import { searchPassagesByMeaning } from "@/features/library/server/semantic-search";

const searchSchema = z.object({
  query: z.string().trim().min(2, "Do akshar ya zyada likho.").max(300, "Search query bahut lambi hai."),
  lang: z.enum(LANG_CODES).optional(),
  limit: z.number().int().min(1).max(10).optional(),
});

export const POST = defineRoute(
  { auth: "profile", body: searchSchema },
  async ({ supabase, user, body }) => {
    return searchPassagesByMeaning(supabase, user.id, body);
  }
);
