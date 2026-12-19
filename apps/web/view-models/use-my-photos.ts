"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PHOTO_PAGE_SIZE,
  fetchMyPhotos,
  myPhotosKey,
  myPhotosOwnerKey,
  type CoreClient,
  type MyPhotosOwner,
  type PhotoCard,
} from "@ajinkyans/core/client";
import { cursorFromPhotograph, type PhotoCursor } from "@ajinkyans/core";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { archiveTileModel, type TileGroup } from "./archive-tiles";
import { memberImages } from "./photo-images";
import { usePhotoLightbox } from "./use-photo-lightbox";

const noPhotos: PhotoCard[] = [];

/**
 * Me's list: the member's own photographs, newest posted first, held ones marked, a page at a time, with the photo
 * viewer. Read through the member's own session (packages/core/src/my-photos.ts), so the database's rules decide what
 * comes back. Without a session there is nothing to read and nothing is asked for.
 */
export function useMyPhotos(owner: MyPhotosOwner | null) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const [cursor, setCursor] = useState<PhotoCursor | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);
  const ready = client != null && owner != null;
  // Without a session the query is switched off, so its reader is never called.
  const query = useQuery({
    queryKey: myPhotosKey(owner?.id ?? "", cursor),
    queryFn: () => fetchMyPhotos(client as CoreClient, owner as MyPhotosOwner, cursor),
    enabled: ready,
  });
  const page = ready ? (query.data ?? noPhotos) : noPhotos;
  const photos = useMemo(() => (cursor ? [...earlier, ...page] : page), [cursor, earlier, page]);
  // One group with no year: Me is in the order things were posted, not the year they were taken.
  const groups = useMemo<TileGroup[]>(
    () => (photos.length === 0 ? [] : [{ year: null, tiles: photos.map((photo) => archiveTileModel(photo, memberImages)) }]),
    [photos],
  );
  const lightbox = usePhotoLightbox(photos, memberImages);
  const loading = ready && query.isLoading;

  const loadMore = useCallback(() => {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(cursorFromPhotograph(last));
  }, [page, photos]);

  // After an upload: back to the newest page, read again.
  const refresh = useCallback(async () => {
    setCursor(null);
    setEarlier([]);
    if (owner) await queries.invalidateQueries({ queryKey: myPhotosOwnerKey(owner.id) });
  }, [owner, queries]);

  return {
    groups,
    imagesFor: memberImages,
    loading,
    empty: ready && query.isSuccess && photos.length === 0,
    error: query.isError && photos.length === 0 ? copy.archive.loadFailed : null,
    canLoadMore: ready && page.length === PHOTO_PAGE_SIZE,
    loadMore,
    refresh,
    openPhoto: lightbox.openPhoto,
    openPhotograph: lightbox.openById,
    closePhotograph: lightbox.close,
    previousPhotograph: lightbox.previous,
    nextPhotograph: lightbox.next,
    hasPrevious: lightbox.hasPrevious,
    hasNext: lightbox.hasNext,
  };
}
