import { photoImagePath, photoVersion, variantSize, type PhotoCard, type Size } from "@ajinkyans/core";
import type { ImagePhoto, PhotoImageUrls } from "./photo-images";
import { photoAlt } from "./photograph-caption";

/** One photograph as the viewer draws it: small at once, then screen-size, then full-size once the member has zoomed far in. */
export type ViewerPhoto = {
  id: string;
  alt: string;
  thumb: string | null;
  display: string | null;
  // Null where the visitor may not load it.
  fullSize: string | null;
  // Null when it is not known.
  size: Size | null;
};
export type ViewerPhotoFor = (photo: PhotoCard & ImagePhoto, imagesFor: (photo: ImagePhoto) => PhotoImageUrls) => ViewerPhoto;

export const viewerPhoto: ViewerPhotoFor = (photo, imagesFor) => ({
  id: photo.id,
  alt: photoAlt(photo),
  ...imagesFor(photo),
  fullSize: null,
  size: variantSize({ width: photo.width ?? null, height: photo.height ?? null }, "display"),
});

/** A member's, who may load the full-size copy too. Its address has no link: the server asks the database about each one. */
export const memberViewerPhoto: ViewerPhotoFor = (photo, imagesFor) => ({
  ...viewerPhoto(photo, imagesFor),
  fullSize: photoImagePath(photo.id, "master", photoVersion(photo.updated_at)),
});
