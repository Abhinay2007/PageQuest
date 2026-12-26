import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { createChallenge } from "@/features/duels/server/service";

const createChallengeSchema = z.object({
  attemptId: z.string().trim().min(1).max(64),
});

export const POST = defineRoute(
  { auth: "profile", body: createChallengeSchema, status: 201 },
  async ({ supabase, user, profile, body }) => {
    const challenge = await createChallenge(supabase, user.id, profile, body);
    return { challenge };
  }
);
