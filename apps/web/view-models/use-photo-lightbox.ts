"use client";

import { useMemo } from "react";
import type { FeedCard } from "@ajinkyans/core/client";
import { useLightbox } from "./use-lightbox";

// The viewer for a list of photographs, and the open one with its two neighbours, which the viewer keeps ready on either side:
// the member's archive and the family link both use it. Null is a photograph still on its way, or none on that side.
export function usePhotoLightbox(photos: readonly (FeedCard | null)[]) {
  const ids = useMemo(() => photos.map((photo) => photo?.id ?? null), [photos]);
  const lightbox = useLightbox(ids);
  const near = (step: number) => (lightbox.index == null ? null : (photos[lightbox.index + step] ?? null));
  return { ...lightbox, openPhoto: near(0), previousPhoto: near(-1), nextPhoto: near(1) };
}
