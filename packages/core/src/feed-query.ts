import { PHOTO_PAGE_SIZE } from "./constants";
import type { DatabaseFunctions } from "./database-functions";
import type { PhotoFilters } from "./queries";

// Where the next page of a newest-posted-first list starts: the last photograph's posted time and id. The Feed, a Batch
// page and Me all page this way.
export type FeedCursor = { createdAt: string; id: string };

export function feedCursorFrom(photo: { created_at: string; id: string }): FeedCursor {
  return { createdAt: photo.created_at, id: photo.id };
}

// Exactly what feed_photos is sent for one page. The database refuses a page over PHOTO_PAGE_MAX and checks visibility
// itself (it runs as the caller), so nothing here widens what can be read.
export function feedArgs(filters: PhotoFilters): Required<DatabaseFunctions["feed_photos"]["Args"]> {
  return {
    p_batch: filters.batchYear ?? null,
    p_decade: filters.decade ?? null,
    p_house: filters.house ?? null,
    p_occasion: filters.occasion ?? null,
    p_school_number: filters.schoolNumber ?? null,
    p_cursor_created_at: filters.cursor?.createdAt ?? null,
    p_cursor_id: filters.cursor?.id ?? null,
    // One photograph's own page asks for a page of one.
    p_limit: filters.photoId ? 1 : PHOTO_PAGE_SIZE,
    p_uploader: filters.uploaderId ?? null,
    p_photo_id: filters.photoId ?? null,
  };
}
