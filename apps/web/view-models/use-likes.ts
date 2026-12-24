"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CARD_LIST_ROOTS, likePhoto, likeViewOf, unlikePhoto, withLikeView, type FeedPost, type LikeFacts, type LikeView } from "@ajinkyans/core";
import { useOptionalSupabase } from "@/components/providers-context";
import { copy } from "@/content/copy";

export type { LikeView };
// The part of this view-model the action row needs.
export type LikesModel = { viewOf: (photoId: string) => LikeView; toggle: (photoId: string) => unknown };

const unknown: LikeView = { liked: false, count: null };

// A like the server agreed to, and what the card said before it, so a fresh list from the server wins over it.
type Agreed = { before: LikeView; now: LikeView };
const same = (a: LikeView, b: LikeView) => a.liked === b.liked && a.count === b.count;

/**
 * Likes for the photographs on screen. Each card arrives with its own count and yes (the same call that listed it), so
 * nothing is asked for. A like or unlike shows at once and is undone, with the content file's message, if the server
 * refuses; one the server agreed to is also written into the pages already in memory, so coming back to a list shows it.
 * Only the photograph's id is sent; the database decides who liked and whether it is allowed. While one like or unlike is
 * on its way for a photograph, more taps on it send nothing, so requests never cross.
 */
export function useLikes(photos: readonly LikeFacts[]) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  const cards = useMemo(() => new Map(photos.map((photo) => [photo.id, likeViewOf(photo)] as const)), [photos]);
  // What the member just did, shown until the server answers; and what the server agreed to, for pages no longer in the cache.
  const [pending, setPending] = useState<ReadonlyMap<string, LikeView>>(() => new Map());
  const [agreed, setAgreed] = useState<ReadonlyMap<string, Agreed>>(() => new Map());
  const sending = useRef(new Set<string>());

  const viewOf = useCallback(
    (photoId: string) => {
      const card = cards.get(photoId);
      const kept = agreed.get(photoId);
      return pending.get(photoId) ?? (kept && card && same(kept.before, card) ? kept.now : card) ?? unknown;
    },
    [pending, agreed, cards],
  );

  const settle = useCallback((photoId: string) => {
    sending.current.delete(photoId);
    setPending((before) => {
      const after = new Map(before);
      after.delete(photoId);
      return after;
    });
  }, []);

  const remember = useCallback(
    (photoId: string, before: LikeView, now: LikeView) => {
      setAgreed((kept) => new Map(kept).set(photoId, { before, now }));
      for (const root of CARD_LIST_ROOTS) {
        queries.setQueriesData<readonly FeedPost[]>({ queryKey: [root] }, (held) => (Array.isArray(held) ? withLikeView(held, photoId, now) : held));
      }
    },
    [queries],
  );

  const toggle = useCallback(
    async (photoId: string) => {
      if (!client || sending.current.has(photoId)) return;
      const before = viewOf(photoId);
      const next: LikeView = {
        liked: !before.liked,
        count: before.count == null ? null : Math.max(0, before.count + (before.liked ? -1 : 1)),
      };
      sending.current.add(photoId);
      setPending((held) => new Map(held).set(photoId, next));
      const answer = next.liked ? await likePhoto(client, photoId) : await unlikePhoto(client, photoId);
      if (answer.ok) remember(photoId, cards.get(photoId) ?? unknown, next);
      else toast.error(copy.likes.failed);
      settle(photoId);
    },
    [client, viewOf, remember, settle, cards],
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
