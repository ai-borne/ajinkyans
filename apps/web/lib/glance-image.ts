import { apiErrors } from "@/content/api";
import { sharedPhotoShown } from "@ajinkyans/core";
import type { FamilyDb } from "./family-service";
import type { ImageViewer, PhotoKeyRow } from "./photo-image";
import { json } from "./responses";

// The family link shows a photograph only if it is clear and not removed: the same rule glance_photos applies when it
// lists them. The database is asked with the service client, so these two conditions ARE the family link's access rule.
// A photograph held for review or removed is not found, so its file is never read.
export async function findGlancePhoto(service: FamilyDb, id: string): Promise<PhotoKeyRow | null> {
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

// The hash is what matchingGlanceHash found for the browser's cookie: the family link's current hash, or nothing.
// With nothing, the answer is the family link's own refusal and no photograph is looked up.
export function glanceImageViewer(hash: string | null, service: FamilyDb): ImageViewer | Response {
  if (!hash) return json({ error: apiErrors.glanceDenied }, 401);
  return { findPhoto: (id) => findGlancePhoto(service, id) };
}

// A batch family link's pictures (Phase 11). The hash is the share cookie's, or nothing. A photograph is looked up only if
// the database's one rule says the live link shows it (share_link_shows); otherwise it is not found and no file is read.
export function sharedImageViewer(hash: string | null, service: FamilyDb): ImageViewer | Response {
  if (!hash) return json({ error: apiErrors.glanceDenied }, 401);
  return { findPhoto: async (id) => ((await sharedPhotoShown(service, hash, id)) ? findGlancePhoto(service, id) : null) };
}
