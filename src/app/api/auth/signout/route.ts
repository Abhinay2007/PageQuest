import { withRouteErrors } from "@/lib/api/route";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const POST = withRouteErrors(async () => {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("[auth] sign-out failed:", error.message);
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
