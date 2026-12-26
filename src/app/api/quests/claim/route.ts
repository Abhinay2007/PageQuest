import { defineRoute } from "@/lib/api/route";
import { claimDailyQuests } from "@/features/quests/server/service";

export const POST = defineRoute({ auth: "profile" }, async ({ supabase, user, profile }) => {
  return claimDailyQuests(supabase, user.id, profile);
});
