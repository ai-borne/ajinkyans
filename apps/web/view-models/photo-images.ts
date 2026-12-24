import { THUMB_MAX_EDGE, photoImagePath, photoVersion, sharedImagePath, variantSize, type PhotoLink, type Size } from "@ajinkyans/core";

// The two pictures a gallery needs for one photograph: a small one for its tile, a larger one for when it is opened.
export type PhotoImageUrls = { thumb: string | null; display: string | null };

// What an address is built from: the photograph, the time its row, and so its files, last changed, and the server's link if the
// card came with one.
export type ImagePhoto = { id: string; updated_at?: string | null; link?: PhotoLink | null };

// A photograph whose size is not known yet is taken to be four to three, the shape of most school photographs.
const FALLBACK_RATIO = 4 / 3;

// The picture size a tile states while its photograph's size is not known: as wide as the thumbnail, four to three.
export const TILE_SIZE: Size = { width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE / FALLBACK_RATIO };

// A signed-in member's archive. Each address holds the photograph's version, so a copy kept on the device is shown until
// the photograph's files change, and then the new ones load from a new address. The device leaves the link out of a copy's name.
export function memberImages(photo: ImagePhoto): PhotoImageUrls {
  const version = photoVersion(photo.updated_at);
  return { thumb: photoImagePath(photo.id, "thumb", version, photo.link), display: photoImagePath(photo.id, "display", version, photo.link) };
}

// A batch family link (Phase 11): its own addresses, checked by its own cookie against the database's one rule.
export function sharedImages(photo: ImagePhoto): PhotoImageUrls {
  const version = photoVersion(photo.updated_at);
  return { thumb: sharedImagePath(photo.id, "thumb", version), display: sharedImagePath(photo.id, "display", version) };
}

export function photoFrameModel(photo: { id: string; width: number | null; height: number | null; updated_at?: string | null }) {
  const version = photoVersion(photo.updated_at);
  return {
    src: photoImagePath(photo.id, "display", version),
    original: photoImagePath(photo.id, "master", version),
    size: variantSize(photo, "display"),
  };
}
