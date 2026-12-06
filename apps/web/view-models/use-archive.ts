"use client";

import { useMemo, useState } from "react";
import { OCCASIONS, PHOTO_HOUSES, labelFor } from "@ajinkyans/core";
import { usePhotos, type PhotoCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { decadeOptions, toPhotoFilters } from "@/lib/archive-filters";
import { useOptionalSupabase } from "@/components/providers";

export function photoAlt(photo: PhotoCard) {
  return copy.archive.alt(photo.capture_year ? String(photo.capture_year) : copy.photo.missingYear);
}

export function photoCaption(photo: PhotoCard) {
  const parts = [photo.capture_year == null ? copy.undated : String(photo.capture_year)];
  if (photo.batch_year) parts.push(copy.archive.batchNamed(photo.batch_year));
  if (photo.house) parts.push(labelFor(PHOTO_HOUSES, photo.house));
  if (photo.occasion) parts.push(labelFor(OCCASIONS, photo.occasion));
  return parts.join(" · ");
}

export function useArchive(presetBatch?: number) {
  const client = useOptionalSupabase();
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [batch, setBatch] = useState(presetBatch ? String(presetBatch) : "");
  const [schoolNumber, setSchoolNumber] = useState("");
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);
  const decades = useMemo(() => decadeOptions(), []);
  const query = usePhotos(client, toPhotoFilters({ batch, decade, house, occasion, schoolNumber, cursor }));
  const page = query.data ?? [];
  const photos = cursor ? [...earlier, ...page] : page;

  function reset(setter: (value: string) => void, value: string) {
    setter(value);
    setCursor(null);
    setEarlier([]);
  }

  function loadEarlier() {
    const last = page[page.length - 1];
    if (!last) return;
    setEarlier(photos);
    setCursor({ before: last.created_at, beforeId: last.id });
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
    photos,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    canLoadEarlier: page.length === 24,
    setDecade: (value: string) => reset(setDecade, value),
    setHouse: (value: string) => reset(setHouse, value),
    setOccasion: (value: string) => reset(setOccasion, value),
    setBatch: (value: string) => reset(setBatch, value),
    setSchoolNumber: (value: string) => reset(setSchoolNumber, value),
    loadEarlier,
  };
}
