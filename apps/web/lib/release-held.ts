import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchCaptainReview, type Database } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { canReleaseHeld } from "./captain-review";

export type ReleaseResult = { ok: true } | { ok: false; status: 403; error: string };

const refused: ReleaseResult = { ok: false, status: 403, error: apiErrors.cannotAllow };

// Releases a held photograph for someone allowed to. The member's role and the captain review setting are read first
// (the setting from the database, as its own guard reads it), and a role that cannot be read, or is not allowed to
// release, stops here: the photograph is not touched. The database's own rules and guard still apply to the update.
export async function releaseHeldPhoto(input: {
  client: SupabaseClient<Database>;
  userId: string;
  photoId: string;
}): Promise<ReleaseResult> {
  const [{ data: profile, error: roleError }, captainReview] = await Promise.all([
    input.client.from("profiles").select("role").eq("id", input.userId).maybeSingle(),
    fetchCaptainReview(input.client),
  ]);
  if (roleError || !canReleaseHeld(profile?.role, captainReview)) return refused;
  const { data, error } = await input.client
    .from("photos")
    .update({ moderation_status: "clear" })
    .eq("id", input.photoId)
    .select("id");
  if (error || !data?.length) return refused;
  return { ok: true };
}
