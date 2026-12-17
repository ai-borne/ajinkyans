import type { SupabaseClient } from "@supabase/supabase-js";
import { uploadKeySchema, type Database, type ModerationDecision, type ModerationStatus } from "@ajinkyans/core";

// Postgres says 23505 when a unique rule refuses a row. Here that rule is "one upload key per uploader".
const DUPLICATE_KEY_CODE = "23505";

export type SavedUpload = { id: string; moderation_status: ModerationStatus };

// No key at all is allowed, so a page that was open before this change still uploads. A key that is not a real key is refused.
export function readUploadKey(value: FormDataEntryValue | null): { ok: true; key: string | null } | { ok: false } {
  if (value === null) return { ok: true, key: null };
  const parsed = uploadKeySchema.safeParse(value);
  return parsed.success ? { ok: true, key: parsed.data } : { ok: false };
}

export function isDuplicateKeyError(code: string | undefined): boolean {
  return code === DUPLICATE_KEY_CODE;
}

// The same answer a first save gives. A photograph that is not clear yet is reported as held, as the first save would.
export function replayResult(saved: SavedUpload): { id: string; moderation: ModerationDecision } {
  return { id: saved.id, moderation: saved.moderation_status === "clear" ? "clear" : "quarantined" };
}

// Only the member's own photographs are searched, through their own signed-in client, so row security still applies.
// A failed lookup finds nothing. The database's unique rule still stops a second copy, so this never lets one through.
export async function findSavedUpload(
  client: SupabaseClient<Database>,
  userId: string,
  key: string,
): Promise<SavedUpload | null> {
  const { data, error } = await client
    .from("photos")
    .select("id, moderation_status")
    .eq("uploader_id", userId)
    .eq("upload_key", key)
    .maybeSingle();
  return error ? null : data;
}
