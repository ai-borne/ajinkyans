"use client";

import { useCallback, useMemo } from "react";
import type { PhotoCard } from "@ajinkyans/core/client";
import type { ImagePhoto, PhotoImageUrls } from "./photo-images";
import { useLightbox } from "./use-lightbox";

// The viewer for a list of photographs: the member's archive and the family link both use it. The pictures it
// preloads are the same versioned display addresses the open photograph is drawn from.
export function usePhotoLightbox(photos: readonly PhotoCard[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls) {
  const ids = useMemo(() => photos.map((photo) => photo.id), [photos]);
  const urlAt = useCallback(
    (index: number) => {
      const photo = photos[index];
      return photo ? imagesFor(photo).display : null;
    },
    [photos, imagesFor],
  );
  const lightbox = useLightbox({ ids, urlAt });
  const openPhoto = lightbox.index == null ? null : (photos[lightbox.index] ?? null);
  return {
    ...lightbox,
    openPhoto,
    openById: (id: string) => lightbox.open(ids.indexOf(id)),
  };
}
