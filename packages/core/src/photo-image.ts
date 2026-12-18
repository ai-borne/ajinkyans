import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE } from "./constants";

// The copies of one photograph, smallest first. The image address only ever takes one of these.
export const PHOTO_IMAGE_VARIANTS = ["thumb", "display", "master"] as const;
export type PhotoImageVariant = (typeof PHOTO_IMAGE_VARIANTS)[number];

// How long a browser may keep a copy before it asks again. Asking again re-checks who may see the photograph.
export const PHOTO_IMAGE_CACHE_SECONDS = 24 * 60 * 60;

export function isPhotoImageVariant(value: unknown): value is PhotoImageVariant {
  return typeof value === "string" && (PHOTO_IMAGE_VARIANTS as readonly string[]).includes(value);
}

export function variantMaxEdge(variant: PhotoImageVariant): number {
  if (variant === "thumb") return THUMB_MAX_EDGE;
  if (variant === "display") return DISPLAY_MAX_EDGE;
  return MASTER_MAX_EDGE;
}

// The one stable address a copy loads from. It holds only the id and the copy, so a browser can keep the file.
export function photoImagePath(id: string, variant: PhotoImageVariant): string {
  return `/api/v1/photos/${id}/image/${variant}`;
}

// A photograph id is a UUID. Anything else is refused before it reaches the database or storage.
export const photoIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
