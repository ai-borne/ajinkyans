"use client";

import { useMemo, useState } from "react";
import { feedCursorFrom, photosQueryOptions, usePhotos, type FeedCard, type FeedCursor, type PhotoCard } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { archiveFiltersActive, archivePresentation, sheetFilterCount } from "@/lib/archive-presentation";
import { memberFetch } from "@/lib/member-fetch";
import { pageOpenedAt } from "@/lib/page-opened";
import { joinPages, lastBeforeMore } from "./join-pages";
import { memberImages } from "./photo-images";
import { useFetchAhead } from "./use-fetch-ahead";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";

const noPhotos: PhotoCard[] = [];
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
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const decades = useMemo(() => decadeOptions(), []);
  const batch = presetBatch != null ? String(presetBatch) : "";
  const fields = { batch, decade, house, occasion, schoolNumber };
  const inHand = firstPhotos && cursor == null && sheetFilterCount(fields) === 0 ? { photos: firstPhotos, readAt: pageOpenedAt() } : undefined;
  const query = usePhotos(ask, toPhotoFilters({ ...fields, cursor }), inHand);
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const last = lastBeforeMore(page);
  const next = useMemo(
    () => (ask && last ? photosQueryOptions(ask, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor: feedCursorFrom(last) })) : null),
    [ask, last, batch, decade, house, occasion, schoolNumber],
  );
  const dropIfChanged = useFetchAhead(next);
  // An empty page means one of two things: the archive has nothing, or the filters match nothing. Only a filtered first page
  // that came back empty needs telling apart, so only then is the unfiltered Feed asked for (the same page the Feed holds).
  const filtered = archiveFiltersActive(fields);
  const needCensus = filtered && cursor == null && query.isSuccess && page.length === 0;
  const census = usePhotos(needCensus ? ask : null, toPhotoFilters({ batch: "", decade: "", house: "", occasion: "", schoolNumber: "", cursor: null }));
  const known = query.isSuccess && (!needCensus || census.isSuccess);
  const archiveEmpty = known && (needCensus ? (census.data?.length ?? 0) === 0 : !filtered && photos.length === 0);
  const filtersActive = archiveEmpty ? false : filtered;
  const presentation = archivePresentation({
    photoCount: known ? photos.length : 0,
    passoutYear,
    filtersActive: known ? filtersActive : false,
  });
  const { photos: shown, ...grid } = usePhotoGrid(photos, memberImages);
  const likes = useLikes(shown);
  const blocked: "loading" | "error" | null =
    !answered(query) || (needCensus && !answered(census))
      ? "loading"
      : (query.isError && photos.length === 0) || (needCensus && census.isError)
        ? "error"
        : null;

  function clearPage() {
    setCursor(null);
    setEarlier([]);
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

  function loadMore() {
    if (!last) return;
    dropIfChanged();
    setEarlier(photos);
    setCursor(feedCursorFrom(last));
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
    canLoadMore: last != null,
    setDecade: choose(setDecade),
    setHouse: choose(setHouse),
    setOccasion: choose(setOccasion),
    setSchoolNumber: choose(setSchoolNumber),
    clearFilters,
    loadMore,
    likes,
    ...grid,
  };
}
