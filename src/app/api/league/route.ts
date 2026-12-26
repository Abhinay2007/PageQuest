import { defineRoute } from "@/lib/api/route";
import { getWeeklyLeague } from "@/features/league/server/service";

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user }) => {
  return getWeeklyLeague(supabase, user.id);
});
