import { defineRoute } from "@/lib/api/route";
import { listWords } from "@/features/vocabulary/server/service";

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user }) => {
  const words = await listWords(supabase, user.id);
  return { words };
});
