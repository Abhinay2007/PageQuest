import "server-only";
import { createClient, type User } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "./server";

/**
 * Resolve the authenticated Supabase user for an API request.
 * Supports both the SSR cookie session (browser) and an Authorization: Bearer <access_token> header.
 */
export async function getUserFromRequest(request: Request): Promise<User | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const env = getSupabasePublicEnv();
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error) return null;
    return data.user ?? null;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}
