import type { CoreClient } from "./queries";

// "refused": the database answered but removed nothing (not allowed, already removed, or no such photograph or post).
// "failed": the call itself went wrong.
export type RemoveResult = { ok: true } | { ok: false; reason: "refused" | "failed" };

type RemoveClient = Pick<CoreClient, "rpc">;

// Only an answer that is an id counts as removed; anything else, or any error, never does.
async function settle(call: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<RemoveResult> {
  try {
    const { data, error } = await call();
    if (error) return { ok: false, reason: "failed" };
    return typeof data === "string" && data !== "" ? { ok: true } : { ok: false, reason: "refused" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// The one way the app removes a photograph: the database's own remove_photo(), which holds the rule for who may.
// A direct update cannot do it (the row rules refuse it for everyone), so the app never tries one.
export async function removePhoto(client: RemoveClient, photoId: string): Promise<RemoveResult> {
  return settle(() => client.rpc("remove_photo", { p_photo_id: photoId }));
}

// The one way it removes a post, with every photograph in it: remove_post(), which lets a member remove their own and an
// admin any.
export async function removePost(client: RemoveClient, postId: string): Promise<RemoveResult> {
  return settle(() => client.rpc("remove_post", { p_post_id: postId }));
}
