import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { startQuizAttempt } from "@/features/boss-battle/server/service";

const startQuizSchema = z.object({
  passageId: z.string().trim().min(1).max(120),
});

export const POST = defineRoute(
  { auth: "profile", body: startQuizSchema, status: 201 },
  async ({ supabase, user, body }) => {
    return startQuizAttempt(supabase, user.id, body.passageId);
  }
);
