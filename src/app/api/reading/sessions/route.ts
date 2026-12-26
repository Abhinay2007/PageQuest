import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { startReadingSession } from "@/features/reading/server/service";

const startSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
});

export const POST = defineRoute(
  { auth: "profile", body: startSchema, status: 201 },
  async ({ supabase, user, body }) => {
    return startReadingSession(supabase, user.id, body.passageId);
  }
);
