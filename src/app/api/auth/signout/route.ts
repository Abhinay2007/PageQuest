import { errorResponse } from "@/lib/api/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("[auth] sign-out failed:", error.message);
    }
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
