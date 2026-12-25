import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdminEnv } from "@/lib/env";

let cached: { url: string; key: string; client: SupabaseClient } | null = null;

/**
 * Service-role Supabase client.
 * NEVER import this module from a Client Component. All authoritative reads/writes
 * happen through server route handlers using this client.
 */
export function createAdminClient(): SupabaseClient {
  const env = getSupabaseAdminEnv();
  if (cached && cached.url === env.NEXT_PUBLIC_SUPABASE_URL && cached.key === env.SUPABASE_SERVICE_ROLE_KEY) {
    return cached.client;
  }
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  cached = { url: env.NEXT_PUBLIC_SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, client };
  return client;
}
