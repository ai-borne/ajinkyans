"use client";

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { feedCursorFrom, photoFiltersKey, postsQueryOptions, usePosts, type FeedPost } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { archivePresentation, filterChips, sheetFilterCount } from "@/lib/archive-presentation";
import { memberFetch } from "@/lib/member-fetch";
import { pageOpenedAt } from "@/lib/page-opened";
import { memberImages } from "./photo-images";
import { useFetchAhead } from "./use-fetch-ahead";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";
import { usePagePlace, usePhotoPages } from "./use-photo-pages";
import { useWhenAdded } from "./use-when-added";
import { useWhenGone } from "./use-when-gone";

/** One post with all its photographs, from the app's own server. */
export const askForPost = (postId: string) => postsQueryOptions(memberFetch, { postId });

// A page that was handed over is an answer too, though this browser never fetched it.
const answered = (page: { isFetched: boolean; data: unknown }) => page.isFetched || page.data !== undefined;

// The Feed (every year) and a Batch page (that one year), newest first: the posts, the Filter sheet's choices, and the viewer.
// `firstPosts` is the first page when the server sent it with the screen. It is read again only once it is no longer fresh.
export function useArchive(presetBatch: number | undefined, passoutYear: number | null, firstPosts?: readonly FeedPost[]) {
  const client = useOptionalSupabase();
  const queries = useQueryClient();
  // The lists come from the app's own server, and only for a member who is signed in.
  const ask = client ? memberFetch : null;
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [schoolNumber, setSchoolNumber] = useState("");
  const place = usePagePlace();
  const { cursor } = place;
  const decades = useMemo(() => decadeOptions(), []);
  const batch = presetBatch != null ? String(presetBatch) : "";
  const fields = { batch, decade, house, occasion, schoolNumber };
  const filtered = sheetFilterCount(fields) > 0;
  const inHand = firstPosts && cursor == null && !filtered ? { posts: firstPosts, readAt: pageOpenedAt() } : undefined;
  const query = usePosts(ask, toPhotoFilters({ ...fields, cursor }), inHand);
  // Further down, the first page is still read again when the app comes back: what has gone from it is on the screen too. It is watched
  // from the start and not only from there on, or going on to the next page would read it again.
  usePosts(ask, toPhotoFilters({ ...fields, cursor: null }));
  const { page, posts, last, canLoadMore, moreFailed, loadMore } = usePhotoPages(place, query);
  const next = useMemo(
    () => (ask && last ? postsQueryOptions(ask, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor: feedCursorFrom(last) })) : null),
    [ask, last, batch, decade, house, occasion, schoolNumber],
  );
  const dropIfChanged = useFetchAhead(next);
  // Nothing shown means one of two things: there is nothing here yet, or the filters match nothing. Only a filtered first page
  // that came back empty needs telling apart, so only then is this screen's unfiltered list looked at, which it most often holds.
  const needCensus = filtered && cursor == null && query.isSuccess && page.length === 0;
  const census = usePosts(needCensus ? ask : null, toPhotoFilters({ batch, decade: "", house: "", occasion: "", schoolNumber: "", cursor: null }));
  const nothingYet = needCensus && census.data?.length === 0;
  const presentation = archivePresentation({
    photoCount: posts.length,
    passoutYear,
    batchYear: presetBatch ?? null,
    filtersActive: filtered && !nothingYet,
  });
  const { photos, ...grid } = usePhotoGrid(posts, memberImages, askForPost);
  const likes = useLikes(photos);
  // With photographs on the screen nothing takes their place: the next page's own waiting or failure shows below them.
  const waiting = !answered(query) || (needCensus && !answered(census));
  const failed = query.isError || (needCensus && census.isError);
  const blocked: "loading" | "error" | null = posts.length > 0 ? null : waiting ? "loading" : failed ? "error" : null;

  useWhenAdded(() => {
    place.startOver();
    void queries.invalidateQueries({ queryKey: photoFiltersKey(toPhotoFilters({ ...fields, cursor: null })) });
  }, grid.openPhoto != null);
  useWhenGone({ earlier: place.earlier, shown: photos, open: grid.openPhoto, startOver: place.startOver });

  function clearPage() {
    place.startOver();
    grid.closePhotograph();
  }

  function choose(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      clearPage();
    };
  }

  const setters = { decade: setDecade, house: setHouse, occasion: setOccasion, schoolNumber: setSchoolNumber };

  function clearFilters() {
    for (const set of Object.values(setters)) set("");
    clearPage();
  }

  return {
    client,
    presentation,
    blocked,
    decades,
    decade,
    house,
    occasion,
    schoolNumber,
    activeFilters: sheetFilterCount(fields),
    chips: filterChips(fields).map((chip) => ({ ...chip, onRemove: () => choose(setters[chip.field])("") })),
    imagesFor: memberImages,
    loading: query.isLoading,
    error: blocked === "error" ? copy.archive.loadFailed : null,
    canLoadMore,
    moreFailed,
    setDecade: choose(setDecade),
    setHouse: choose(setHouse),
    setOccasion: choose(setOccasion),
    setSchoolNumber: choose(setSchoolNumber),
    clearFilters,
    loadMore: () => loadMore(dropIfChanged),
    likes,
    ...grid,
  };
}
