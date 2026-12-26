import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { resolvePassageForUser } from "@/features/reading/server/passages";

const paramsSchema = z.object({ passageId: z.string() });

export const GET = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ supabase, user, params }) => {
    const passage = await resolvePassageForUser(supabase, user.id, params.passageId);
    return { passage };
  }
);
