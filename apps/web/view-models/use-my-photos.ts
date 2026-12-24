"use client";

import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  feedCursorFrom,
  myPhotosOwnerKey,
  myPhotosQueryOptions,
  type MyPhotosOwner,
} from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { memberFetch } from "@/lib/member-fetch";
import { memberImages } from "./photo-images";
import { askForPost } from "./use-archive";
import { useFetchAhead } from "./use-fetch-ahead";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";
import { usePagePlace, usePhotoPages } from "./use-photo-pages";

/**
 * Me's list: the member's own posts, newest first, held ones marked, a page at a time, with the photo
 * viewer. Read by the app's own server through the member's own session (packages/core/src/my-photos.ts), so the database's rules decide what
 * comes back. Without a session there is nothing to read and nothing is asked for.
 */
export function useMyPhotos(owner: MyPhotosOwner | null) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const place = usePagePlace();
  const { startOver } = place;
  const ready = client != null && owner != null;
  const ownerId = owner?.id ?? "";
  // Without a session the query is switched off, so nothing is asked for.
  const query = useQuery({ ...myPhotosQueryOptions(memberFetch, ownerId, place.cursor), enabled: ready });
  const { posts, last, canLoadMore, moreFailed, loadMore } = usePhotoPages(place, { ...query, data: ready ? query.data : undefined });
  const next = useMemo(() => (last ? myPhotosQueryOptions(memberFetch, ownerId, feedCursorFrom(last)) : null), [last, ownerId]);
  const dropIfChanged = useFetchAhead(next);
  const { photos, ...grid } = usePhotoGrid(posts, memberImages, askForPost);
  const likes = useLikes(photos);
  const loading = ready && query.isLoading;

  // After an upload: back to the newest page, read again.
  const refresh = useCallback(async () => {
    startOver();
    if (owner) await queries.invalidateQueries({ queryKey: myPhotosOwnerKey(owner.id) });
  }, [owner, queries, startOver]);

  return {
    imagesFor: memberImages,
    loading,
    empty: ready && query.isSuccess && posts.length === 0,
    error: query.isError && posts.length === 0 ? copy.archive.loadFailed : null,
    canLoadMore,
    moreFailed,
    loadMore: () => loadMore(dropIfChanged),
    refresh,
    likes,
    ...grid,
  };
}
