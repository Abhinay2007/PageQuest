import { defineRoute } from "@/lib/api/route";
import { getDailyQuests } from "@/features/quests/server/service";

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user, profile }) => {
  return getDailyQuests(supabase, user.id, profile);
});
