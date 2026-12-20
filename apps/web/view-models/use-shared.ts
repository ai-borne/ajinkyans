"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { feedCursorFrom, type FeedCursor, type PhotoCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { hasMorePages, joinPages } from "./join-pages";
import { sharedImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";

const noPhotos: PhotoCard[] = [];

async function fetchSharedPage(cursor: FeedCursor | null): Promise<PhotoCard[]> {
  const params = new URLSearchParams();
  if (cursor) {
    params.set("createdAt", cursor.createdAt);
    params.set("id", cursor.id);
  }
  const response = await fetch(`/api/v1/shared/photos?${params}`, { credentials: "include" });
  const body = (await response.json().catch(() => ({}))) as { photos?: PhotoCard[]; error?: unknown };
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : copy.shared.failed);
  return body.photos ?? noPhotos;
}

/**
 * A batch family link's grid and viewer, a page at a time, newest posted first. The browser has no member session: the
 * private cookie set when the link was opened is all it sends, and every picture comes from the shared view's addresses.
 */
export function useShared() {
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const query = useQuery({
    queryKey: ["shared", cursor?.createdAt ?? null, cursor?.id ?? null] as const,
    queryFn: () => fetchSharedPage(cursor),
  });
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const grid = usePhotoGrid(photos, sharedImages);

  function loadMore() {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(feedCursorFrom(last));
  }

  return {
    imagesFor: sharedImages,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    canLoadMore: hasMorePages(page.length),
    loadMore,
    ...grid,
  };
}
