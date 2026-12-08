"use client";

import { useMemo, useState } from "react";
import {
  PHOTO_PAGE_SIZE,
  buildPhotographCaption,
  cursorFromPhotograph,
  groupPhotographsByCaptureYear,
  type PhotoCursor,
} from "@ajinkyans/core";
import { usePhotos, type PhotoCard } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { useDisplayUrlMap } from "./use-display-urls";
import { useLightbox } from "./use-lightbox";

const noPhotos: PhotoCard[] = [];

export function photoAlt(photo: PhotoCard) {
  const when = photo.capture_on ?? (photo.capture_year == null ? copy.photo.missingYear : String(photo.capture_year));
  return copy.archive.alt(when);
}

export function photoCaption(photo: PhotoCard) {
  return buildPhotographCaption({
    captureOn: photo.capture_on,
    occasion: photo.occasion,
    house: photo.house,
    note: photo.occasion_note,
    tags: (photo.tagged_usernames ?? []).map((username) => ({ schoolNumber: username, username })),
    undatedLabel: copy.undated,
  });
}

export function useArchive(presetBatch?: number) {
  const client = useOptionalSupabase();
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [batch, setBatch] = useState(presetBatch ? String(presetBatch) : "");
  const [schoolNumber, setSchoolNumber] = useState("");
  const [cursor, setCursor] = useState<PhotoCursor | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);
  const decades = useMemo(() => decadeOptions(), []);
  const query = usePhotos(client, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor }));
  const page = query.data ?? noPhotos;
  const photos = useMemo(() => (cursor ? [...earlier, ...page] : page), [cursor, earlier, page]);
  const ids = useMemo(() => photos.map((photo) => photo.id), [photos]);
  const urlQuery = useDisplayUrlMap(client, ids);
  const groups = useMemo(() => groupPhotographsByCaptureYear(photos), [photos]);
  const lightbox = useLightbox(photos.length);
  const openPhoto = lightbox.index == null ? null : (photos[lightbox.index] ?? null);

  function reset(setter: (value: string) => void, value: string) {
    setter(value);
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
    decades,
    decade,
    house,
    occasion,
    batch,
    schoolNumber,
    lockedBatch: presetBatch != null,
    groups,
    urls: urlQuery.data ?? {},
    loading: query.isLoading,
    error:
      query.error instanceof Error
        ? query.error.message
        : urlQuery.error instanceof Error
          ? urlQuery.error.message
          : null,
    canLoadMore: page.length === PHOTO_PAGE_SIZE,
    setDecade: (value: string) => reset(setDecade, value),
    setHouse: (value: string) => reset(setHouse, value),
    setOccasion: (value: string) => reset(setOccasion, value),
    setBatch: (value: string) => reset(setBatch, value),
    setSchoolNumber: (value: string) => reset(setSchoolNumber, value),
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
