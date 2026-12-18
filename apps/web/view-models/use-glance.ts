"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PHOTO_PAGE_SIZE, cursorFromPhotograph, groupPhotographsByCaptureYear, type PhotoCursor } from "@ajinkyans/core";
import type { PhotoCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { archiveTileGroups } from "./archive-tiles";
import { glanceImages } from "./photo-images";
import { useLightbox } from "./use-lightbox";

const noPhotos: PhotoCard[] = [];

async function readJson(response: Response) {
  return (await response.json()) as { photos?: PhotoCard[]; error?: string };
}

async function fetchGlancePage(cursor: PhotoCursor | null) {
  const params = new URLSearchParams();
  if (cursor) {
    if (cursor.captureOn) params.set("captureOn", cursor.captureOn);
    params.set("createdAt", cursor.createdAt);
    params.set("id", cursor.id);
  }
  const response = await fetch(`/api/v1/glance/photos?${params}`, { credentials: "include" });
  const body = await readJson(response);
  if (!response.ok) throw new Error(body.error ?? copy.glance.failed);
  return body.photos ?? noPhotos;
}

export function useGlance() {
  const [cursor, setCursor] = useState<PhotoCursor | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);
  const query = useQuery({
    queryKey: ["glance", cursor?.captureOn ?? null, cursor?.createdAt ?? null, cursor?.id ?? null] as const,
    queryFn: () => fetchGlancePage(cursor),
  });
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? [...earlier, ...page] : page), [cursor, earlier, page]);
  const lightbox = useLightbox(photos.length);
  const openPhoto = lightbox.index == null ? null : (photos[lightbox.index] ?? null);

  function loadMore() {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(cursorFromPhotograph(last));
  }

  return {
    groups: useMemo(() => archiveTileGroups(groupPhotographsByCaptureYear(photos), glanceImages), [photos]),
    imagesFor: glanceImages,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    canLoadMore: page.length === PHOTO_PAGE_SIZE,
    loadMore,
    openPhotograph: (id: string) => lightbox.open(photos.findIndex((photo) => photo.id === id)),
    closePhotograph: lightbox.close,
    previousPhotograph: lightbox.previous,
    nextPhotograph: lightbox.next,
    hasPrevious: lightbox.hasPrevious,
    hasNext: lightbox.hasNext,
    openPhoto,
  };
}
