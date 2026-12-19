"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cursorFromPhotograph, type PhotoCursor } from "@ajinkyans/core";
import type { PhotoCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { hasMorePages, joinPages } from "./join-pages";
import { glanceImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";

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
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const query = useQuery({
    queryKey: ["glance", cursor?.captureOn ?? null, cursor?.createdAt ?? null, cursor?.id ?? null] as const,
    queryFn: () => fetchGlancePage(cursor),
  });
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const grid = usePhotoGrid(photos, glanceImages);

  function loadMore() {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(cursorFromPhotograph(last));
  }

  return {
    imagesFor: glanceImages,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    canLoadMore: hasMorePages(page.length),
    loadMore,
    ...grid,
  };
}
