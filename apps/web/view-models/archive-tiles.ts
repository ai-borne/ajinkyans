import type { PhotoCard } from "@ajinkyans/core";
import { galleryRows } from "@/lib/gallery-layout";
import { variantSize, type Size } from "@/lib/image-sizes";
import { placeholderTone, type PlaceholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "./photo-images";

// Everything a gallery tile needs, worked out before it is drawn, so the screen only has to draw it.
export type TileModel = {
  id: string;
  photo: PhotoCard;
  // The thumbnail's address. Never a larger copy.
  url: string | null;
  // The thumbnail's size in pixels, or null while the photograph's size is not known. The screen reserves the tile's
  // box from it, and falls back to four to three when it is null.
  width: number | null;
  height: number | null;
  // The soft colour the tile shows while its picture loads.
  placeholder: PlaceholderTone;
  // True only when the photograph is known to be held for review. An unknown status is never shown as held.
  held: boolean;
};

export type TileGroup = { year: number | null; tiles: TileModel[] };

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

// The archive's groups with a tile for each photograph, in exactly the order the groups came in.
export function archiveTileGroups(
  groups: readonly { year: number | null; photos: readonly PhotoCard[] }[],
  imagesFor: (photo: ImagePhoto) => PhotoImageUrls,
): TileGroup[] {
  return groups.map((group) => ({ year: group.year, tiles: group.photos.map((photo) => archiveTileModel(photo, imagesFor)) }));
}

// The width and height a tile states for its picture: the thumbnail's own, or the four to three box when not known.
export function tileImageSize(tile: TileModel): Size {
  return tile.width != null && tile.height != null ? { width: tile.width, height: tile.height } : TILE_SIZE;
}

export type LaidOutTile = { tile: TileModel; box: Size; row: number };

// Each tile with the box the layout reserved for it on a screen of this width, in the order the tiles came in.
export function laidOutTiles(tiles: readonly TileModel[], screenWidth: number): LaidOutTile[] {
  return galleryRows(tiles, screenWidth).flatMap((row, rowIndex) =>
    row.tiles.map((placed) => ({
      tile: tiles[placed.index] as TileModel,
      box: { width: placed.width, height: placed.height },
      row: rowIndex,
    })),
  );
}
