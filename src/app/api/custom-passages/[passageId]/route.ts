import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { deleteCustomPassage } from "@/features/library/server/custom-passages";

const paramsSchema = z.object({ passageId: z.string() });

export const DELETE = defineRoute(
  { params: paramsSchema },
  async ({ supabase, user, params }) => {
    await deleteCustomPassage(supabase, user.id, params.passageId);
    return { ok: true };
  }
);
