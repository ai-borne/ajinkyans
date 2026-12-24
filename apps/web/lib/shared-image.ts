import { apiErrors } from "@/content/api";
import { sharedPhotoShown } from "@ajinkyans/core";
import type { FamilyDb } from "./family-service";
import type { ImageViewer, PhotoKeyRow } from "./photo-image";
import { familyKeeping } from "./photo-keeping";
import { json } from "./responses";

// A family link shows a photograph only if it is clear and not removed. The database is asked with the service client,
// so these two conditions, with share_link_shows below, ARE the family link's access rule. A photograph held for review
// or removed is not found, so its file is never read.
export async function findFamilyPhoto(service: FamilyDb, id: string): Promise<PhotoKeyRow | null> {
  const { data, error } = await service
    .from("photos")
    .select("display_key, thumb_key, master_key, updated_at")
    .eq("id", id)
    .eq("moderation_status", "clear")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// A batch family link's pictures (Phase 11). The hash is the share cookie's, or nothing. A photograph is looked up only if
// the database's one rule says the live link shows it (share_link_shows); otherwise it is not found and no file is read.
export function sharedImageViewer(hash: string | null, service: FamilyDb): ImageViewer | Response {
  if (!hash) return json({ error: apiErrors.familyLinkDenied }, 401);
  return {
    findPhoto: async (id) => ((await sharedPhotoShown(service, hash, id)) ? findFamilyPhoto(service, id) : null),
    keeping: familyKeeping,
  };
}
