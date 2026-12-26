import { withRouteErrors } from "@/lib/api/route";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const POST = withRouteErrors(async () => {
  const supabase = await createSupabaseServerClient();

  const { data: existing } = await supabase.auth.getUser();
  if (existing.user) {
    return Response.json({ authenticated: true, userId: existing.user.id, existing: true });
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    console.error("[auth] anonymous sign-in failed:", error?.message);
    return Response.json(
      { error: "Abhi sign-in nahi ho paya — thodi der baad try karo.", code: "AUTH_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  return Response.json(
    { authenticated: true, userId: data.user.id, existing: false },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
});
