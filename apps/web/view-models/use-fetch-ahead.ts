"use client";

import { useCallback, useEffect } from "react";
import { useQueryClient, type FetchQueryOptions, type QueryKey } from "@tanstack/react-query";
import type { FeedCard } from "@ajinkyans/core/client";
import { afterPaint } from "@/lib/after-paint";
import { connection, mayFetchAhead } from "@/lib/connection";

/**
 * Reads a list's next page once the page before it has been drawn, so "Load more" has it at once. One page ahead and never two:
 * the one after is read only when this one is shown. Only the cards are read, not their pictures. `next` is null when there
 * is no next page, and must stay the same object until the next page is a different one.
 *
 * Call what it gives back just before showing that page. If something the member did since has changed the lists, the page is
 * thrown away and read afresh: after a block, the blocked member's photographs must not flash up from an earlier reading.
 */
export function useFetchAhead<Key extends QueryKey>(next: FetchQueryOptions<FeedCard[], Error, FeedCard[], Key> | null): () => void {
  const queries = useQueryClient();

  useEffect(() => {
    if (!next || !mayFetchAhead(connection())) return;
    return afterPaint(() => void queries.prefetchQuery(next));
  }, [next, queries]);

  return useCallback(() => {
    if (next && queries.getQueryState(next.queryKey)?.isInvalidated) queries.removeQueries({ queryKey: next.queryKey, exact: true });
  }, [next, queries]);
}
