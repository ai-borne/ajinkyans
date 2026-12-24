"use client";

import { useCallback, useState } from "react";
import { useQueries, type QueryKey, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";
import type { FeedPost } from "@ajinkyans/core/client";
import type { RestOfPost } from "./post-photos";

/** How a screen asks for one post with all its photographs: a member from the feed, a family visitor from their link. */
export type AskForPost<Key extends QueryKey> = (postId: string) => UseQueryOptions<FeedPost[], Error, FeedPost[], Key>;

const answers = (results: UseQueryResult<FeedPost[]>[]): RestOfPost[] =>
  results.map(({ data, isError }) => ({ post: data?.[0] ?? null, failed: isError || data?.length === 0 }));

/**
 * A list brings only each post's first photographs. This asks for the rest of the posts the member has gone on into, one request
 * each and once only. `reach` is safe to call as often as a finger moves.
 */
export function useRestOfPosts<Key extends QueryKey>(ask: AskForPost<Key>) {
  const [reached, setReached] = useState<readonly string[]>([]);
  const results = useQueries({ queries: reached.map(ask), combine: answers });
  const reach = useCallback(
    (ids: readonly string[]) => setReached((before) => (ids.every((id) => before.includes(id)) ? before : [...new Set([...before, ...ids])])),
    [],
  );
  return { restOf: useCallback((postId: string): RestOfPost | undefined => results[reached.indexOf(postId)], [results, reached]), reach };
}
