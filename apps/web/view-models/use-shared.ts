"use client";

import { useQuery } from "@tanstack/react-query";
import type { FeedCursor, PhotoCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { sharedImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";
import { usePagePlace, usePhotoPages } from "./use-photo-pages";

async function fetchSharedPage(cursor: FeedCursor | null): Promise<PhotoCard[]> {
  const params = new URLSearchParams();
  if (cursor) {
    params.set("createdAt", cursor.createdAt);
    params.set("id", cursor.id);
  }
  const response = await fetch(`/api/v1/shared/photos?${params}`, { credentials: "include" });
  const body = (await response.json().catch(() => ({}))) as { photos?: PhotoCard[]; error?: unknown };
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : copy.shared.failed);
  return body.photos ?? [];
}

/**
 * A batch family link's grid and viewer, a page at a time, newest posted first. The browser has no member session: the
 * private cookie set when the link was opened is all it sends, and every picture comes from the shared view's addresses.
 */
export function useShared() {
  const place = usePagePlace();
  const { cursor } = place;
  const query = useQuery({
    queryKey: ["shared", cursor?.createdAt ?? null, cursor?.id ?? null] as const,
    queryFn: () => fetchSharedPage(cursor),
  });
  const { photos, canLoadMore, moreFailed, loadMore } = usePhotoPages(place, query);
  const grid = usePhotoGrid(photos, sharedImages);

  return {
    imagesFor: sharedImages,
    loading: query.isLoading,
    error: photos.length === 0 && query.error instanceof Error ? query.error.message : null,
    canLoadMore,
    moreFailed,
    loadMore: () => loadMore(),
    ...grid,
  };
}
