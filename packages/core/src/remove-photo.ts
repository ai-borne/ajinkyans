import type { CoreClient } from "./queries";

// "refused": the database answered but removed nothing (not allowed, already removed, or no such photograph).
// "failed": the call itself went wrong.
export type RemovePhotoResult = { ok: true } | { ok: false; reason: "refused" | "failed" };

// The one way the app removes a photograph: the database's own remove_photo(), which holds the rule for who may.
// A direct update cannot do it (the row rules refuse it for everyone), so the app never tries one. Only an answer that
// is an id counts as removed; anything else, or any error, never does.
export async function removePhoto(client: Pick<CoreClient, "rpc">, photoId: string): Promise<RemovePhotoResult> {
  try {
    const { data, error } = await client.rpc("remove_photo", { p_photo_id: photoId });
    if (error) return { ok: false, reason: "failed" };
    return typeof data === "string" && data !== "" ? { ok: true } : { ok: false, reason: "refused" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
