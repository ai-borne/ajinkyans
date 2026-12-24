"use client";

import { useMemo, useState } from "react";
import { feedCursorFrom, photosQueryOptions, usePhotos, type FeedCard } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { archivePresentation, sheetFilterCount } from "@/lib/archive-presentation";
import { memberFetch } from "@/lib/member-fetch";
import { pageOpenedAt } from "@/lib/page-opened";
import { memberImages } from "./photo-images";
import { useFetchAhead } from "./use-fetch-ahead";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";
import { usePagePlace, usePhotoPages } from "./use-photo-pages";

// A page that was handed over is an answer too, though this browser never fetched it.
const answered = (page: { isFetched: boolean; data: unknown }) => page.isFetched || page.data !== undefined;

// The Feed (every year) and a Batch page (that one year), newest posted first: the photographs, the Filter sheet's choices, and the viewer.
// `firstPhotos` is the first page when the server sent it with the screen. It is read again only once it is no longer fresh.
export function useArchive(presetBatch: number | undefined, passoutYear: number | null, firstPhotos?: readonly FeedCard[]) {
  const client = useOptionalSupabase();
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
  const inHand = firstPhotos && cursor == null && !filtered ? { photos: firstPhotos, readAt: pageOpenedAt() } : undefined;
  const query = usePhotos(ask, toPhotoFilters({ ...fields, cursor }), inHand);
  const { page, photos, last, canLoadMore, moreFailed, loadMore } = usePhotoPages(place, query);
  const next = useMemo(
    () => (ask && last ? photosQueryOptions(ask, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor: feedCursorFrom(last) })) : null),
    [ask, last, batch, decade, house, occasion, schoolNumber],
  );
  const dropIfChanged = useFetchAhead(next);
  // Nothing shown means one of two things: there is nothing here yet, or the filters match nothing. Only a filtered first page
  // that came back empty needs telling apart, so only then is this screen's unfiltered list looked at, which it most often holds.
  const needCensus = filtered && cursor == null && query.isSuccess && page.length === 0;
  const census = usePhotos(needCensus ? ask : null, toPhotoFilters({ batch, decade: "", house: "", occasion: "", schoolNumber: "", cursor: null }));
  const nothingYet = needCensus && census.data?.length === 0;
  const presentation = archivePresentation({
    photoCount: photos.length,
    passoutYear,
    batchYear: presetBatch ?? null,
    filtersActive: filtered && !nothingYet,
  });
  const { photos: shown, ...grid } = usePhotoGrid(photos, memberImages);
  const likes = useLikes(shown);
  // With photographs on the screen nothing takes their place: the next page's own waiting or failure shows below them.
  const waiting = !answered(query) || (needCensus && !answered(census));
  const failed = query.isError || (needCensus && census.isError);
  const blocked: "loading" | "error" | null = photos.length > 0 ? null : waiting ? "loading" : failed ? "error" : null;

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

  function clearFilters() {
    for (const set of [setDecade, setHouse, setOccasion, setSchoolNumber]) set("");
    clearPage();
  }

  return {
    client,
    presentation,
    blocked,
    // The batch the list is showing, if any, for the Add button to carry.
    batchYear: batch === "" ? null : Number(batch),
    decades,
    decade,
    house,
    occasion,
    schoolNumber,
    activeFilters: sheetFilterCount(fields),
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
