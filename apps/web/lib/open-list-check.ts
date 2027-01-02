import type { QueryClient } from "@tanstack/react-query";
import { listOf, makeOpenListCheck, type FeedPost, type OpenListCheck } from "@ajinkyans/core/client";

const checks = new WeakMap<QueryClient, OpenListCheck>();

/** What asks about the open lists of a visit: one for all of them, and it lasts as long as the visit's memory (lib/query-client.ts). */
export function openListCheck(queries: QueryClient): OpenListCheck {
  const check = checks.get(queries) ?? makeOpenListCheck();
  checks.set(queries, check);
  return check;
}

/** The photographs on every page of this list in memory. A page that is to be read again before it is shown does not count. */
export const photosInMemory = (queries: QueryClient, list: string): string[] =>
  queries
    .getQueryCache()
    .findAll({ predicate: ({ queryKey, state }) => !state.isInvalidated && Array.isArray(state.data) && listOf(queryKey) === list })
    .flatMap(({ state }) => (state.data as FeedPost[]).flatMap(({ photos }) => photos.map(({ id }) => id)));
