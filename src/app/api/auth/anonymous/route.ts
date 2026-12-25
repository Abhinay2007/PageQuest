import { ApiError, errorResponse } from "@/lib/api/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();

    const { data: existing } = await supabase.auth.getUser();
    if (existing.user) {
      return Response.json({ authenticated: true, userId: existing.user.id, existing: true });
    }

    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.user) {
      console.error("[auth] anonymous sign-in failed:", error?.message);
      throw new ApiError(
        503,
        "AUTH_UNAVAILABLE",
        "Abhi sign-in nahi ho paya — thodi der baad try karo."
      );
    }

    return Response.json(
      { authenticated: true, userId: data.user.id, existing: false },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
