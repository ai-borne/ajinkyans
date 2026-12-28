"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { QueryKey } from "@tanstack/react-query";
import type { FeedPost } from "@ajinkyans/core/client";
import { archiveTiles } from "./archive-tiles";
import { leaveViewerAndSheet } from "./lightbox";
import type { ImagePhoto, PhotoImageUrls } from "./photo-images";
import { placeInPost, postsAround, viewerPhotos, withTheRest, withoutRemoved } from "./post-photos";
import { usePhotoLightbox } from "./use-photo-lightbox";
import { useRestOfPosts, type AskForPost } from "./use-rest-of-posts";
import { sheetOnTop } from "./use-sheet";

/**
 * A list of posts as a grid or as cards, and the viewer over it, shared by the Feed, Batch, Me and the family link: one tile per
 * post, the viewer over every photograph of every post, and what was removed from the viewer taken out at once. It stays out even
 * when a page read before the removal still has it, until the list is read afresh.
 */
export function usePhotoGrid<Key extends QueryKey>(
  posts: readonly FeedPost[],
  imagesFor: (photo: ImagePhoto) => PhotoImageUrls,
  ask: AskForPost<Key>,
) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const { restOf, reach } = useRestOfPosts(ask);
  const shown = useMemo(() => withoutRemoved(posts.map((post) => withTheRest(post, restOf(post.id))), removed), [posts, restOf, removed]);
  const tiles = useMemo(() => archiveTiles(shown, imagesFor), [shown, imagesFor]);
  const inViewer = useMemo(() => viewerPhotos(shown, (post) => restOf(post.id)?.failed !== true), [shown, restOf]);
  const photos = useMemo(() => inViewer.filter((photo) => photo != null), [inViewer]);
  const lightbox = usePhotoLightbox(inViewer);

  // The open post is read whole at once, and so are the ones either side, so going on never waits.
  const openId = lightbox.openPhoto?.id ?? null;
  useEffect(() => reach(postsAround(shown, openId)), [reach, shown, openId]);

  const takeOut = useCallback(
    (id: string, open: boolean) => {
      setRemoved((before) => (before.has(id) ? before : new Set([...before, id])));
      // Removed from the open photograph's details: the sheet and the viewer close together, back on the grid.
      if (open && sheetOnTop()) leaveViewerAndSheet(window.history);
    },
    [],
  );
  const postOf = useCallback((photoId: string) => shown.find((post) => post.photos.some((photo) => photo.id === photoId)) ?? null, [shown]);

  // Only the list's newest page is ever read again, so a post on an earlier one is asked for by itself.
  const readTagsAgain = (photoId: string) => {
    const post = postOf(photoId);
    if (post) reach([post.id]);
  };

  return {
    // Every photograph in hand, with whatever each carries (its likes, for the Like button).
    photos,
    tiles,
    postOf,
    readTagsAgain,
    // The member has gone on into a post, so the rest of its photographs are wanted.
    reachPost: useCallback((postId: string) => reach([postId]), [reach]),
    openPhoto: lightbox.openPhoto,
    previousPhoto: lightbox.previousPhoto,
    nextPhoto: lightbox.nextPhoto,
    // Which of its post's photographs is open: "3 of 12".
    place: useMemo(() => placeInPost(shown, openId), [shown, openId]),
    openPhotograph: lightbox.open,
    closePhotograph: lightbox.close,
    previousPhotograph: lightbox.previous,
    nextPhotograph: lightbox.next,
    removePhotograph: (id: string) => takeOut(id, id === openId),
    removePost: (id: string) => takeOut(id, openId != null && postOf(openId)?.id === id),
  };
}
