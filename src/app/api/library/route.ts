import { defineRoute } from "@/lib/api/route";
import { getLibraryCatalog } from "@/features/library/server/catalog";

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user }) => {
  return getLibraryCatalog(supabase, user.id);
});
