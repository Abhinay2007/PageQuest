import { z } from "zod";
import { LANG_CODES } from "@/content/languages";
import { defineRoute } from "@/lib/api/route";
import {
  createCustomPassage,
  listCustomPassages,
} from "@/features/library/server/custom-passages";
import {
  CUSTOM_PASSAGE_MAX_CHARS,
  CUSTOM_PASSAGE_TITLE_MAX_CHARS,
} from "@/features/library/passage-text";

const createSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Passage ka shirshak likho.")
    .max(CUSTOM_PASSAGE_TITLE_MAX_CHARS, `Shirshak ${CUSTOM_PASSAGE_TITLE_MAX_CHARS} akshar se chhota rakho.`),
  text: z
    .string()
    .min(1, "Text paste karo.")
    .max(CUSTOM_PASSAGE_MAX_CHARS + 10_000, "Text bahut lamba hai."),
  lang: z.enum(LANG_CODES).optional(),
});

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user }) => {
  const passages = await listCustomPassages(supabase, user.id);
  return { passages };
});

export const POST = defineRoute(
  { auth: "profile", body: createSchema, status: 201 },
  async ({ supabase, user, body }) => {
    const passage = await createCustomPassage(supabase, user.id, body);
    return { passage };
  }
);
