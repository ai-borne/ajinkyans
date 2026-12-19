import type { PhotoCard } from "@ajinkyans/core";
import { variantSize, type Size } from "@/lib/image-sizes";
import { placeholderTone, type PlaceholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "./photo-images";

// Everything a gallery tile needs, worked out before it is drawn, so the screen only has to draw it.
export type TileModel = {
  id: string;
  photo: PhotoCard;
  // The thumbnail's address. Never a larger copy.
  url: string | null;
  // The thumbnail's size in pixels, or null while the photograph's size is not known. The tile states it on its picture,
  // and states the four to three box when it is null. The tile's own square does not depend on it.
  width: number | null;
  height: number | null;
  // The soft colour the tile shows while its picture loads.
  placeholder: PlaceholderTone;
  // True only when the photograph is known to be held for review. An unknown status is never shown as held.
  held: boolean;
};

export function archiveTileModel(photo: PhotoCard, imagesFor: (photo: ImagePhoto) => PhotoImageUrls): TileModel {
  const size = variantSize({ width: photo.width ?? null, height: photo.height ?? null }, "thumb");
  return {
    id: photo.id,
    photo,
    url: imagesFor(photo).thumb,
    width: size?.width ?? null,
    height: size?.height ?? null,
    placeholder: placeholderTone(photo.id),
    held: photo.held === true,
  };
}

// A tile for each photograph, in exactly the order the list came in.
export function archiveTiles(photos: readonly PhotoCard[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls): TileModel[] {
  return photos.map((photo) => archiveTileModel(photo, imagesFor));
}

// The width and height a tile states for its picture: the thumbnail's own, or the four to three box when not known.
export function tileImageSize(tile: TileModel): Size {
  return tile.width != null && tile.height != null ? { width: tile.width, height: tile.height } : TILE_SIZE;
}
