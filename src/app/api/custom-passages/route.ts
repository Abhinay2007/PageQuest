import { z } from "zod";
import { errorResponse } from "@/lib/api/errors";
import { requireUser, requireUserAndBody } from "@/lib/api/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile } from "@/features/profile/server/store";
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
  lang: z.enum(["hi", "en"]).optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const supabase = createAdminClient();
    await requireProfile(supabase, user.id);
    const passages = await listCustomPassages(supabase, user.id);
    return Response.json({ passages });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { user, body } = await requireUserAndBody(request, createSchema);
    const supabase = createAdminClient();
    const passage = await createCustomPassage(supabase, user.id, body);
    return Response.json({ passage }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
