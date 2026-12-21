"use client";

import { useCallback, useMemo, useState } from "react";
import type { PhotoCard } from "@ajinkyans/core/client";
import { archiveTiles } from "./archive-tiles";
import { leaveViewerAndSheet } from "./lightbox";
import type { ImagePhoto, PhotoImageUrls } from "./photo-images";
import { usePhotoLightbox } from "./use-photo-lightbox";
import { sheetOnTop } from "./use-sheet";

/**
 * A photograph list's grid and viewer, shared by the Feed, Batch, Me and the family link: one tile per photograph, the
 * viewer over the same list, and the photographs removed from the viewer taken out at once. A removed photograph stays
 * out even when a page read before the removal still has it, until the list is read afresh.
 */
export function usePhotoGrid(photos: readonly PhotoCard[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const shown = useMemo(() => (removed.size === 0 ? photos : photos.filter((photo) => !removed.has(photo.id))), [photos, removed]);
  const tiles = useMemo(() => archiveTiles(shown, imagesFor), [shown, imagesFor]);
  const lightbox = usePhotoLightbox(shown, imagesFor);

  const openId = lightbox.openPhoto?.id ?? null;
  const removePhotograph = useCallback(
    (id: string) => {
      setRemoved((before) => (before.has(id) ? before : new Set([...before, id])));
      // Removed from the open photograph's details: the sheet and the viewer close together, back on the grid.
      if (id === openId && sheetOnTop()) leaveViewerAndSheet(window.history);
    },
    [openId],
  );

  return {
    // The photographs the tiles are drawn from, with whatever each card carries (its likes, for the Like button).
    photos: shown,
    tiles,
    openPhoto: lightbox.openPhoto,
    hasPrevious: lightbox.hasPrevious,
    hasNext: lightbox.hasNext,
    openPhotograph: lightbox.openById,
    closePhotograph: lightbox.close,
    previousPhotograph: lightbox.previous,
    nextPhotograph: lightbox.next,
    removePhotograph,
  };
}
