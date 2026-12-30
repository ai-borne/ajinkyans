import { QueryClient } from "@tanstack/react-query";
import { LISTS_FRESH_MS } from "@ajinkyans/core";
import { watchForGonePhotos } from "./gone-photos";

// The member pages' memory of what they have read. A list is shown again without asking while it is fresh. An action
// that changes a list marks it for reading again (view-models/use-lists-changed.ts).
export function makeQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: LISTS_FRESH_MS } } });
}

let kept: QueryClient | null = null;

/** One memory for the visit in a browser. On the server a new, empty one for each page drawn, so members never share one. */
export function queryClient(): QueryClient {
  if (typeof window === "undefined") return makeQueryClient();
  if (!kept) {
    kept = makeQueryClient();
    watchForGonePhotos(kept);
  }
  return kept;
}
