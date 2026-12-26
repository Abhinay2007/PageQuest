import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { getChallenge } from "@/features/duels/server/service";

const paramsSchema = z.object({ code: z.string() });

export const GET = defineRoute(
  { auth: "optional", params: paramsSchema },
  async ({ supabase, user, params }) => {
    const challenge = await getChallenge(supabase, user?.id ?? null, params.code);
    return { challenge };
  }
);
