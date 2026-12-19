import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdmin, type Database } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

export type ReleaseResult = { ok: true } | { ok: false; status: 403; error: string };

const refused: ReleaseResult = { ok: false, status: 403, error: apiErrors.cannotAllow };

// Releases a held photograph for an admin. The member's role is read first, and a role that cannot be read, or is not
// admin, stops here: the photograph is not touched. The database's own rules and release guard still apply to the update.
export async function releaseHeldPhoto(input: {
  client: SupabaseClient<Database>;
  userId: string;
  photoId: string;
}): Promise<ReleaseResult> {
  const { data: profile, error: roleError } = await input.client.from("profiles").select("role").eq("id", input.userId).maybeSingle();
  if (roleError || !isAdmin(profile?.role)) return refused;
  const { data, error } = await input.client
    .from("photos")
    .update({ moderation_status: "clear" })
    .eq("id", input.photoId)
    .select("id");
  if (error || !data?.length) return refused;
  return { ok: true };
}
