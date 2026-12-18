import { THUMB_MAX_EDGE, photoImagePath } from "@ajinkyans/core";
import { variantSize, type Size } from "@/lib/image-sizes";

// The two pictures a gallery needs for one photograph: a small one for its tile, a larger one for when it is opened.
export type PhotoImageUrls = { thumb: string | null; display: string | null };

// A tile reserves a four to three box as wide as the thumbnail, so nothing jumps when the picture arrives.
export const TILE_SIZE: Size = { width: THUMB_MAX_EDGE, height: (THUMB_MAX_EDGE * 3) / 4 };

// A signed-in member's archive. The addresses never change, so the browser keeps each file.
export function memberImages(id: string): PhotoImageUrls {
  return { thumb: photoImagePath(id, "thumb"), display: photoImagePath(id, "display") };
}

// The family link has no member session, so it still loads one signed display address for both.
export function signedImages(urls: Readonly<Record<string, string>>): (id: string) => PhotoImageUrls {
  return (id) => ({ thumb: urls[id] ?? null, display: urls[id] ?? null });
}

export function photoFrameModel(photo: { id: string; width: number | null; height: number | null }) {
  return {
    src: photoImagePath(photo.id, "display"),
    original: photoImagePath(photo.id, "master"),
    size: variantSize(photo, "display"),
  };
}
