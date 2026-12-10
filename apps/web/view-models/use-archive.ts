"use client";

import { useMemo, useState } from "react";
import { PHOTO_PAGE_SIZE, cursorFromPhotograph, groupPhotographsByCaptureYear, type PhotoCursor } from "@ajinkyans/core";
import { usePhotos, type PhotoCard } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { archiveBatchYear, archiveFiltersActive, archivePresentation } from "@/lib/archive-presentation";
import { photoAlt, photoCaption, photoCaptionLines } from "./photograph-caption";
import { useDisplayUrlMap } from "./use-display-urls";
import { useLightbox } from "./use-lightbox";

export { photoAlt, photoCaption, photoCaptionLines };

const noPhotos: PhotoCard[] = [];

export function useArchive(presetBatch: number | undefined, passoutYear: number | null) {
  const client = useOptionalSupabase();
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [schoolNumber, setSchoolNumber] = useState("");
  const [scope, setScopeState] = useState<"yours" | "all">("yours");
  const [moreOpen, setMoreOpen] = useState(false);
  const [cursor, setCursor] = useState<PhotoCursor | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);
  const decades = useMemo(() => decadeOptions(), []);
  const initialBatch = archiveBatchYear(passoutYear);
  const batch =
    presetBatch != null ? String(presetBatch) : scope === "all" || initialBatch == null ? "" : String(initialBatch);
  const censusFilters = toPhotoFilters({
    batch: "",
    decade: "",
    house: "",
    occasion: "",
    schoolNumber: "",
    cursor: null,
  });
  const census = usePhotos(client, censusFilters);
  const query = usePhotos(client, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor }));
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? [...earlier, ...page] : page), [cursor, earlier, page]);
  const archiveEmpty = census.isSuccess && (census.data?.length ?? 0) === 0;
  const filtersActive = archiveEmpty ? false : archiveFiltersActive({ batch, decade, house, occasion, schoolNumber });
  const presentation = archivePresentation({
    photoCount: archiveEmpty || !census.isSuccess ? 0 : photos.length,
    passoutYear,
    filtersActive: census.isSuccess ? filtersActive : false,
    moreOpen,
  });
  const ids = useMemo(() => photos.map((photo) => photo.id), [photos]);
  const urlQuery = useDisplayUrlMap(client, ids);
  const groups = useMemo(() => groupPhotographsByCaptureYear(photos), [photos]);
  const lightbox = useLightbox(photos.length);
  const openPhoto = lightbox.index == null ? null : (photos[lightbox.index] ?? null);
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
    lightbox.close();
  }

  function loadMore() {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor(cursorFromPhotograph(last));
  }

  return {
    client,
    presentation,
    blocked,
    lockedBatch: presetBatch != null,
    scope: initialBatch == null || scope === "all" ? ("all" as const) : scope,
    decades,
    decade,
    house,
    occasion,
    schoolNumber,
    groups,
    urls: urlQuery.data ?? {},
    loading: query.isLoading,
    error: blocked === "error" || urlQuery.isError ? copy.archive.loadFailed : null,
    canLoadMore: page.length === PHOTO_PAGE_SIZE,
    setScope: (value: "yours" | "all") => {
      setScopeState(value);
      clearPage();
    },
    toggleMore: () => setMoreOpen((open) => !open),
    setDecade: (value: string) => {
      setDecade(value);
      clearPage();
    },
    setHouse: (value: string) => {
      setHouse(value);
      clearPage();
    },
    setOccasion: (value: string) => {
      setOccasion(value);
      clearPage();
    },
    setSchoolNumber: (value: string) => {
      setSchoolNumber(value);
      clearPage();
    },
    loadMore,
    openPhotograph: (id: string) => lightbox.open(photos.findIndex((photo) => photo.id === id)),
    closePhotograph: lightbox.close,
    previousPhotograph: lightbox.previous,
    nextPhotograph: lightbox.next,
    hasPrevious: lightbox.hasPrevious,
    hasNext: lightbox.hasNext,
    openPhoto,
  };
}
