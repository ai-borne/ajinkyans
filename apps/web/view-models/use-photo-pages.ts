"use client";

import { useCallback, useMemo, useState } from "react";
import { feedCursorFrom, type FeedCursor, type PhotoCard } from "@ajinkyans/core/client";
import { joinPages, lastBeforeMore } from "./join-pages";

const noPhotos: readonly PhotoCard[] = [];

/** Where a list has got to: where its newest page starts (null for the first), and the photographs shown before that page. */
export function usePagePlace() {
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState(noPhotos);
  const goOn = useCallback((shown: readonly PhotoCard[], last: PhotoCard) => {
    setEarlier(shown);
    setCursor(feedCursorFrom(last));
  }, []);
  const startOver = useCallback(() => {
    setEarlier(noPhotos);
    setCursor(null);
  }, []);
  return { cursor, earlier, goOn, startOver };
}

type PageAnswer = { data?: readonly PhotoCard[]; isError: boolean; refetch: () => unknown };

/**
 * A list of photographs read a page at a time, for the Feed, Batch, Me and the family link: every photograph so far, whether
 * there are more, and how to show them. The photographs already shown stay while the next page is on its way and if it does not
 * come; `loadMore` then asks for that same page again.
 */
export function usePhotoPages(place: ReturnType<typeof usePagePlace>, answer: PageAnswer) {
  const { cursor, earlier, goOn } = place;
  const page = answer.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const last = lastBeforeMore(page);
  const moreFailed = cursor != null && answer.isError && answer.data === undefined;
  return {
    page,
    photos,
    // The last photograph of a page that can have another after it.
    last,
    canLoadMore: last != null || moreFailed,
    moreFailed,
    /** `before` runs just before the next page is shown. */
    loadMore: (before?: () => void) => {
      if (moreFailed) void answer.refetch();
      if (!last) return;
      before?.();
      goOn(photos, last);
    },
  };
}
