import { variantSize, type PhotoCard, type Size } from "@ajinkyans/core";
import type { PlaceholderTone } from "@/lib/photo-placeholder";
import type { TileModel } from "./archive-tiles";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "./photo-images";

/** A photograph shown whole, worked out before it is drawn. */
export type PostPhoto = {
  id: string;
  photo: PhotoCard;
  // The screen-size copy's address. Never the original's.
  url: string | null;
  // The picture's shape, so its room is kept before it has come. Four to three when it is not known.
  size: Size;
  placeholder: PlaceholderTone;
  held: boolean;
};
/** One card in the list, and the photographs it holds. */
export type PhotoPost = { id: string; photos: readonly PostPhoto[] };

/** One card for each photograph, in the list's order. A card holds a list, so photographs added together can share one later. */
export function photoPosts(tiles: readonly TileModel[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls): PhotoPost[] {
  return tiles.map(({ id, photo, placeholder, held }) => {
    const size = variantSize({ width: photo.width ?? null, height: photo.height ?? null }, "display") ?? TILE_SIZE;
    return { id, photos: [{ id, photo, url: imagesFor(photo).display, size, placeholder, held }] };
  });
}
