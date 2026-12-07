import type { SupabaseClient } from "@supabase/supabase-js";

export async function readSavingsTracker(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from("plans").select("savings_tracker").eq("user_id", userId).maybeSingle();
  const missing = error && ["42703", "PGRST204"].includes(error.code) && /savings_tracker/.test(error.message);
  return { supported: !missing && !error, tracker: data?.savings_tracker ?? null, error: missing ? null : error };
}
