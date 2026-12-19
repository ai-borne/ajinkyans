"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchLikeSummary, likePhoto, unlikePhoto, PHOTO_PAGE_SIZE, type LikeSummary } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";

// What the Like button shows for one photograph. The count is null until it is known; it never says who liked.
export type LikeView = { liked: boolean; count: number | null };
// The part of this view-model the action row needs.
export type LikesModel = { viewOf: (photoId: string) => LikeView; toggle: (photoId: string) => unknown };

const unknown: LikeView = { liked: false, count: null };
const likesKey = (ids: readonly string[]) => ["photo-likes", ...ids] as const;

function pagesOf(ids: readonly string[]): string[][] {
  const pages: string[][] = [];
  for (let start = 0; start < ids.length; start += PHOTO_PAGE_SIZE) pages.push(ids.slice(start, start + PHOTO_PAGE_SIZE));
  return pages;
}

async function readPage(client: CoreClient, ids: readonly string[]): Promise<LikeSummary[]> {
  const answer = await fetchLikeSummary(client, ids);
  if (!answer.ok) throw new Error(answer.reason);
  return answer.summaries;
}

/**
 * Likes for the photographs on screen: one summary call per page of photographs, and a like or unlike that shows at
 * once and is undone, with the content file's message, if the server refuses. Only the photograph's id is sent; the
 * database decides who liked and whether it is allowed. While one like or unlike is on its way for a photograph, more
 * taps on it send nothing, so requests never cross.
 */
export function useLikes(photos: readonly { id: string }[]) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const ids = useMemo(() => photos.map((photo) => photo.id), [photos]);
  const pages = useMemo(() => pagesOf(ids), [ids]);
  const results = useQueries({
    queries: pages.map((page) => ({
      queryKey: likesKey(page),
      queryFn: () => readPage(client as CoreClient, page),
      enabled: client != null,
    })),
  });
  // What the member just did, shown until the server answers.
  const [pending, setPending] = useState<ReadonlyMap<string, LikeView>>(() => new Map());
  const sending = useRef(new Set<string>());

  const known = useMemo(() => {
    const map = new Map<string, LikeView>();
    for (const result of results) {
      for (const summary of result.data ?? []) map.set(summary.photoId, { liked: summary.likedByMe, count: summary.likeCount });
    }
    return map;
  }, [results]);

  const viewOf = useCallback((photoId: string) => pending.get(photoId) ?? known.get(photoId) ?? unknown, [pending, known]);

  const settle = useCallback((photoId: string) => {
    sending.current.delete(photoId);
    setPending((before) => {
      const after = new Map(before);
      after.delete(photoId);
      return after;
    });
  }, []);

  // Keeps what the server agreed to in the page's own summary, so it stays after the pending view is dropped.
  const remember = useCallback(
    (photoId: string, view: LikeView) => {
      const page = pages.find((candidate) => candidate.includes(photoId));
      if (!page || view.count == null) return;
      const summary: LikeSummary = { photoId, likeCount: view.count, likedByMe: view.liked };
      queries.setQueryData<LikeSummary[]>(likesKey(page), (before = []) => [
        ...before.filter((row) => row.photoId !== photoId),
        summary,
      ]);
    },
    [pages, queries],
  );

  const toggle = useCallback(
    async (photoId: string) => {
      if (!client || sending.current.has(photoId)) return;
      const now = viewOf(photoId);
      const next: LikeView = {
        liked: !now.liked,
        count: now.count == null ? null : Math.max(0, now.count + (now.liked ? -1 : 1)),
      };
      sending.current.add(photoId);
      setPending((before) => new Map(before).set(photoId, next));
      const answer = next.liked ? await likePhoto(client, photoId) : await unlikePhoto(client, photoId);
      if (answer.ok) remember(photoId, next);
      else toast.error(copy.likes.failed);
      settle(photoId);
    },
    [client, viewOf, remember, settle],
  );

  // A double tap likes; it never unlikes. A held photograph has no Like, so a double tap on it does nothing.
  const likeByGesture = useCallback(
    (photo: { id: string; held?: boolean | null }) => {
      if (photo.held === true || viewOf(photo.id).liked) return;
      void toggle(photo.id);
    },
    [viewOf, toggle],
  );

  return { viewOf, toggle, likeByGesture };
}
