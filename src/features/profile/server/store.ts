import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { throwDbError } from "@/lib/supabase/errors";
import type { ProfileRow } from "@/types/database";

export async function getProfileRow(
  supabase: SupabaseClient,
  userId: string
): Promise<ProfileRow | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  throwDbError(error, "load profile");
  return (data as ProfileRow | null) ?? null;
}

export async function requireProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<ProfileRow> {
  const profile = await getProfileRow(supabase, userId);
  if (!profile) {
    throw new ApiError(409, "PROFILE_REQUIRED", "Pehle apna profile banao.");
  }
  return profile;
}

export async function upsertProfileRow(
  supabase: SupabaseClient,
  userId: string,
  input: { displayName: string; avatar: string }
): Promise<ProfileRow> {
  const { data, error } = await supabase
    .from("profiles")
    .upsert({ id: userId, display_name: input.displayName, avatar: input.avatar }, { onConflict: "id" })
    .select("*")
    .single();
  throwDbError(error, "save profile");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Profile save nahi ho paya — thodi der baad try karo.");
  }
  return data as ProfileRow;
}
