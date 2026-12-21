"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  feedCursorFrom,
  fetchMyPhotos,
  myPhotosKey,
  myPhotosOwnerKey,
  type CoreClient,
  type FeedCursor,
  type MyPhotosOwner,
  type PhotoCard,
} from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { hasMorePages, joinPages } from "./join-pages";
import { memberImages } from "./photo-images";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";

const noPhotos: PhotoCard[] = [];

/**
 * Me's list: the member's own photographs, newest posted first, held ones marked, a page at a time, with the photo
 * viewer. Read through the member's own session (packages/core/src/my-photos.ts), so the database's rules decide what
 * comes back. Without a session there is nothing to read and nothing is asked for.
 */
export function useMyPhotos(owner: MyPhotosOwner | null) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const ready = client != null && owner != null;
  // Without a session the query is switched off, so its reader is never called.
  const query = useQuery({
    queryKey: myPhotosKey(owner?.id ?? "", cursor),
    queryFn: () => fetchMyPhotos(client as CoreClient, (owner as MyPhotosOwner).id, cursor),
    enabled: ready,
  });
  const page = ready ? (query.data ?? noPhotos) : noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const { photos: shown, ...grid } = usePhotoGrid(photos, memberImages);
  const likes = useLikes(shown);
  const loading = ready && query.isLoading;

  const loadMore = useCallback(() => {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(feedCursorFrom(last));
  }, [page, photos]);

  // After an upload: back to the newest page, read again.
  const refresh = useCallback(async () => {
    setCursor(null);
    setEarlier([]);
    if (owner) await queries.invalidateQueries({ queryKey: myPhotosOwnerKey(owner.id) });
  }, [owner, queries]);

  return {
    imagesFor: memberImages,
    loading,
    empty: ready && query.isSuccess && photos.length === 0,
    error: query.isError && photos.length === 0 ? copy.archive.loadFailed : null,
    canLoadMore: ready && hasMorePages(page.length),
    loadMore,
    refresh,
    likes,
    ...grid,
  };
}
