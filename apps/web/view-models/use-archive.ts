"use client";

import { useMemo, useState } from "react";
import { feedCursorFrom, usePhotos, type FeedCursor, type PhotoCard } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { archiveFiltersActive, archivePresentation, sheetFilterCount } from "@/lib/archive-presentation";
import { hasMorePages, joinPages } from "./join-pages";
import { memberImages } from "./photo-images";
import { useLikes } from "./use-likes";
import { usePhotoGrid } from "./use-photo-grid";

const noPhotos: PhotoCard[] = [];

// The Feed (every year) and a Batch page (that one year), newest posted first: the photographs, the Filter sheet's choices, and the viewer.
export function useArchive(presetBatch: number | undefined, passoutYear: number | null) {
  const client = useOptionalSupabase();
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [schoolNumber, setSchoolNumber] = useState("");
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [earlier, setEarlier] = useState<readonly PhotoCard[]>([]);
  const decades = useMemo(() => decadeOptions(), []);
  const batch = presetBatch != null ? String(presetBatch) : "";
  const fields = { batch, decade, house, occasion, schoolNumber };
  const censusFilters = toPhotoFilters({
    batch: "",
    decade: "",
    house: "",
    occasion: "",
    schoolNumber: "",
    cursor: null,
  });
  const census = usePhotos(client, censusFilters);
  const query = usePhotos(client, toPhotoFilters({ ...fields, cursor }));
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? joinPages(earlier, page) : page), [cursor, earlier, page]);
  const archiveEmpty = census.isSuccess && (census.data?.length ?? 0) === 0;
  const filtersActive = archiveEmpty ? false : archiveFiltersActive(fields);
  const presentation = archivePresentation({
    photoCount: archiveEmpty || !census.isSuccess ? 0 : photos.length,
    passoutYear,
    filtersActive: census.isSuccess ? filtersActive : false,
  });
  const grid = usePhotoGrid(photos, memberImages);
  const likes = useLikes(grid.tiles);
  const blocked: "loading" | "error" | null = !census.isFetched
    ? "loading"
    : census.isError
      ? "error"
      : !archiveEmpty && query.isError && photos.length === 0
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
    const last = page[page.length - 1];
    if (!last) return;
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
    canLoadMore: hasMorePages(page.length),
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
