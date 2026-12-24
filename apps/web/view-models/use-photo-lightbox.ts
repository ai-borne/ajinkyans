"use client";

import { useCallback, useMemo } from "react";
import type { FeedCard } from "@ajinkyans/core/client";
import type { ImagePhoto, PhotoImageUrls } from "./photo-images";
import { useLightbox } from "./use-lightbox";

// The viewer for a list of photographs: the member's archive and the family link both use it. The pictures it
// preloads are the same versioned display addresses the open photograph is drawn from. Null is a photograph still on its way.
export function usePhotoLightbox(photos: readonly (FeedCard | null)[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls) {
  const ids = useMemo(() => photos.map((photo) => photo?.id ?? null), [photos]);
  const urlAt = useCallback(
    (index: number) => {
      const photo = photos[index];
      return photo ? imagesFor(photo).display : null;
    },
    [photos, imagesFor],
  );
  const lightbox = useLightbox({ ids, urlAt });
  return { ...lightbox, openPhoto: lightbox.index == null ? null : (photos[lightbox.index] ?? null) };
}
