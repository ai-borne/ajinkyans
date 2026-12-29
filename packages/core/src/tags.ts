import { queryOptions } from "@tanstack/react-query";
import type { DatabaseFunctions } from "./database-functions";
import { saysSlowDown } from "./database-refusals";
import type { CoreClient } from "./queries";

// Taking a tag off a photograph. The database decides who may (remove_tag and removable_tags in
// supabase/migrations/20270104120000_remove_tags.sql): the member tagged, whoever added the tag, whoever posted the photograph, and admins.

/** A tag this member may remove, by the name the photograph's list shows. `own` when it is their own. */
export type RemovableTag = DatabaseFunctions["removable_tags"]["Returns"][number];
type TagClient = Pick<CoreClient, "rpc">;

/** Which tags of one photograph the signed-in member may remove. Asked only where its details are open, never for a whole list. */
export function removableTagsQueryOptions(client: TagClient | null, photoId: string) {
  return queryOptions({
    queryKey: ["removable-tags", photoId] as const,
    queryFn: async (): Promise<RemovableTag[]> => {
      const { data, error } = await client!.rpc("removable_tags", { p_photo_id: photoId });
      if (error) throw error;
      return data ?? [];
    },
    // The database has just said that this member asks too often.
    retry: (failures, error) => failures < 1 && !saysSlowDown(error),
  });
}

// "refused": the database answered but removed nothing. "tooMany": the member's hour is full. "failed": the call itself went wrong.
export type RemoveTagResult = { ok: true } | { ok: false; reason: "refused" } | { ok: false; reason: "tooMany" } | { ok: false; reason: "failed"; code?: string };

export async function removeTag(client: TagClient, { photoId, tagId }: { photoId: string; tagId: string }): Promise<RemoveTagResult> {
  try {
    const { data, error } = await client.rpc("remove_tag", { p_photo_id: photoId, p_tag_id: tagId });
    if (saysSlowDown(error)) return { ok: false, reason: "tooMany" };
    if (error) return { ok: false, reason: "failed", code: error.code };
    // Only the tag's own id counts as removed; anything else never does.
    return data === tagId ? { ok: true } : { ok: false, reason: "refused" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
