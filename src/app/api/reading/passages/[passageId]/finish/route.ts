import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { finishPassage } from "@/features/reading/server/service";

const paramsSchema = z.object({ passageId: z.string() });

export const POST = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ supabase, user, params }) => {
    return finishPassage(supabase, user.id, params.passageId);
  }
);
