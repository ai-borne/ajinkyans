import { photoIdPattern } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";

// What account deletion reads with the member's own session, so the database's rules decide what they may see: their
// school number, and the ids of the photographs they posted. Nothing here reads anyone else's rows.
export type MemberClient = Pick<CoreClient, "from" | "rpc">;

// The most rows the database hands back for one request, so the list is read a page at a time.
export const OWN_PHOTO_PAGE = 1000;

/** The member's own school number, or null when they have no profile. Throws when it cannot be read. */
export async function ownSchoolNumber(client: MemberClient, userId: string): Promise<string | null> {
  const { data, error } = await client.from("profiles").select("school_number").eq("id", userId).maybeSingle();
  if (error) throw new Error("profile");
  return data?.school_number ?? null;
}

/**
 * The id of every photograph the member posted, removed and held ones included, every page of them, in id order. It
 * comes from own_photo_ids(), which takes nothing and lists only the signed-in member's own (their session cannot read
 * a photograph an admin removed, whose files must go too). Throws when a page cannot be read or an id is not a
 * photograph id, so a caller never deletes from a partial or a strange list.
 */
export async function ownPhotoIds(client: MemberClient): Promise<string[]> {
  const ids: string[] = [];
  for (let start = 0; ; start += OWN_PHOTO_PAGE) {
    const { data, error } = await client
      .rpc("own_photo_ids")
      .order("id")
      .range(start, start + OWN_PHOTO_PAGE - 1);
    if (error || !data) throw new Error("photos");
    for (const row of data) {
      if (typeof row.id !== "string" || !photoIdPattern.test(row.id)) throw new Error("photos");
      ids.push(row.id);
    }
    if (data.length < OWN_PHOTO_PAGE) return ids;
  }
}
