import { THUMB_MAX_EDGE, glanceImagePath, photoImagePath, photoVersion } from "@ajinkyans/core";
import { FALLBACK_RATIO } from "@/lib/gallery-layout";
import { variantSize, type Size } from "@/lib/image-sizes";

// The two pictures a gallery needs for one photograph: a small one for its tile, a larger one for when it is opened.
export type PhotoImageUrls = { thumb: string | null; display: string | null };

// What an address is built from: the photograph and the time its row, and so its files, last changed.
export type ImagePhoto = { id: string; updated_at?: string | null };

// A tile whose photograph's size is not known yet reserves a box as wide as the thumbnail, at the layout's fallback
// shape (four to three), so nothing jumps when the picture arrives.
export const TILE_SIZE: Size = { width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE / FALLBACK_RATIO };

// A signed-in member's archive. Each address holds the photograph's version, so the browser keeps each file until the
// photograph's files change, and then loads the new ones from a new address.
export function memberImages(photo: ImagePhoto): PhotoImageUrls {
  const version = photoVersion(photo.updated_at);
  return { thumb: photoImagePath(photo.id, "thumb", version), display: photoImagePath(photo.id, "display", version) };
}

// The family link has no member session. Its pictures come from its own addresses, which check its own cookie.
export function glanceImages(photo: ImagePhoto): PhotoImageUrls {
  const version = photoVersion(photo.updated_at);
  return { thumb: glanceImagePath(photo.id, "thumb", version), display: glanceImagePath(photo.id, "display", version) };
}

export function photoFrameModel(photo: { id: string; width: number | null; height: number | null; updated_at?: string | null }) {
  const version = photoVersion(photo.updated_at);
  return {
    src: photoImagePath(photo.id, "display", version),
    original: photoImagePath(photo.id, "master", version),
    size: variantSize(photo, "display"),
  };
}
