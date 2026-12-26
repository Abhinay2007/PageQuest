import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { completeReadingSession } from "@/features/reading/server/service";

const paramsSchema = z.object({ sessionId: z.string() });
const completeSchema = z.object({
  activeSeconds: z.number().int().min(0).max(86_400),
});

export const POST = defineRoute(
  { params: paramsSchema, body: completeSchema },
  async ({ supabase, user, params, body }) => {
    return completeReadingSession(supabase, user.id, params.sessionId, body.activeSeconds);
  }
);
