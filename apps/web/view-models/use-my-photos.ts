"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  feedCursorFrom,
  myPhotosOwnerKey,
  myPhotosQueryOptions,
  type FeedCursor,
  type MyPhotosOwner,
  type PhotoCard,
} from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { memberFetch } from "@/lib/member-fetch";
import { joinPages, lastBeforeMore } from "./join-pages";
import { memberImages } from "./photo-images";
import { useFetchAhead } from "./use-fetch-ahead";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";

const noPhotos: PhotoCard[] = [];

/**
 * Me's list: the member's own photographs, newest posted first, held ones marked, a page at a time, with the photo
 * viewer. Read by the app's own server through the member's own session (packages/core/src/my-photos.ts), so the database's rules decide what
 * comes back. Without a session there is nothing to read and nothing is asked for.
 */
export function useMyPhotos(owner: MyPhotosOwner | null) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const ready = client != null && owner != null;
  const ownerId = owner?.id ?? "";
  // Without a session the query is switched off, so nothing is asked for.
  const query = useQuery({ ...myPhotosQueryOptions(memberFetch, ownerId, cursor), enabled: ready });
  const page = ready ? (query.data ?? noPhotos) : noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const last = lastBeforeMore(page);
  const next = useMemo(() => (last ? myPhotosQueryOptions(memberFetch, ownerId, feedCursorFrom(last)) : null), [last, ownerId]);
  const dropIfChanged = useFetchAhead(next);
  const { photos: shown, ...grid } = usePhotoGrid(photos, memberImages);
  const likes = useLikes(shown);
  const loading = ready && query.isLoading;

  const loadMore = useCallback(() => {
    if (!last) return;
    dropIfChanged();
    setEarlier(photos);
    setCursor(feedCursorFrom(last));
  }, [last, photos, dropIfChanged]);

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
    canLoadMore: last != null,
    loadMore,
    refresh,
    likes,
    ...grid,
  };
}
