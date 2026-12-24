"use client";

import { useQuery } from "@tanstack/react-query";
import { postsReadAgain, sharedPagePath, type FeedPageRequest, type FeedPost } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { sharedImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";
import { usePagePlace, usePhotoPages } from "./use-photo-pages";

type SharedPage = Pick<FeedPageRequest, "cursor" | "postId">;

async function fetchSharedPage(asked: SharedPage): Promise<FeedPost[]> {
  const response = await fetch(sharedPagePath(asked), { credentials: "include" });
  const body = (await response.json().catch(() => ({}))) as { posts?: FeedPost[]; error?: unknown };
  if (!response.ok || !Array.isArray(body.posts)) throw new Error(typeof body.error === "string" ? body.error : copy.shared.failed);
  return body.posts;
}

const sharedQuery = ({ cursor = null, postId = null }: SharedPage) => ({
  queryKey: ["shared", cursor?.createdAt ?? null, cursor?.id ?? null, postId] as const,
  queryFn: () => fetchSharedPage({ cursor, postId }),
  structuralSharing: postsReadAgain,
});
const askForSharedPost = (postId: string) => sharedQuery({ postId });

/**
 * A batch family link's posts and viewer, a page at a time, newest first. The browser has no member session: the
 * private cookie set when the link was opened is all it sends, and every picture comes from the shared view's addresses.
 */
export function useShared() {
  const place = usePagePlace();
  const query = useQuery(sharedQuery({ cursor: place.cursor }));
  const { posts, canLoadMore, moreFailed, loadMore } = usePhotoPages(place, query);
  const grid = usePhotoGrid(posts, sharedImages, askForSharedPost);

  return {
    imagesFor: sharedImages,
    loading: query.isLoading,
    error: posts.length === 0 && query.error instanceof Error ? query.error.message : null,
    canLoadMore,
    moreFailed,
    loadMore: () => loadMore(),
    ...grid,
  };
}
