"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { OCCASIONS, PHOTO_HOUSES, labelFor, schoolNumberSchema } from "@ajinkyans/core";
import { usePhotos, type PhotoCard, type PhotoFilters } from "@ajinkyans/core/client";
import { useOptionalSupabase } from "./providers";
import { PhotoFrame } from "./photo-frame";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function ArchiveBrowser({ presetBatch }: { presetBatch?: number }) {
  const client = useOptionalSupabase();
  const [decade, setDecade] = useState("");
  const [house, setHouse] = useState("");
  const [occasion, setOccasion] = useState("");
  const [batch, setBatch] = useState(presetBatch ? String(presetBatch) : "");
  const [schoolNumber, setSchoolNumber] = useState("");
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [earlier, setEarlier] = useState<PhotoCard[]>([]);

  const decades = useMemo(() => {
    const end = Math.floor(new Date().getUTCFullYear() / 10) * 10;
    const values: number[] = [];
    for (let year = 1960; year <= end; year += 10) values.push(year);
    return values;
  }, []);

  const filters: PhotoFilters = {
    batchYear: Number(batch) || null,
    decade: Number(decade) || null,
    house: (house || null) as PhotoFilters["house"],
    occasion: (occasion || null) as PhotoFilters["occasion"],
    schoolNumber: schoolNumberSchema.safeParse(schoolNumber).success ? schoolNumber : null,
    before: cursor?.before ?? null,
    beforeId: cursor?.beforeId ?? null,
  };

  const query = usePhotos(client, filters);
  if (!client) return <p>Add Supabase keys to browse the archive.</p>;

  const page = query.data ?? [];
  const photos = cursor ? [...earlier, ...page] : page;

  function resetAnd(setter: (value: string) => void, value: string) {
    setter(value);
    setCursor(null);
    setEarlier([]);
  }

  return (
    <div className="grid gap-6">
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => event.preventDefault()}>
        <label className="grid gap-1 text-sm">
          Decade
          <select className="h-10 rounded-md border border-maroon-800/20 bg-white px-3" value={decade} onChange={(event) => resetAnd(setDecade, event.target.value)}>
            <option value="">Any</option>
            {decades.map((value) => (
              <option key={value} value={value}>
                {value}s
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Batch
          <Input
            inputMode="numeric"
            value={batch}
            disabled={presetBatch != null}
            onChange={(event) => resetAnd(setBatch, event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          House
          <select className="h-10 rounded-md border border-maroon-800/20 bg-white px-3" value={house} onChange={(event) => resetAnd(setHouse, event.target.value)}>
            <option value="">Any</option>
            {PHOTO_HOUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Occasion
          <select className="h-10 rounded-md border border-maroon-800/20 bg-white px-3" value={occasion} onChange={(event) => resetAnd(setOccasion, event.target.value)}>
            <option value="">Any</option>
            {OCCASIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          School number
          <Input
            inputMode="numeric"
            value={schoolNumber}
            onChange={(event) => resetAnd(setSchoolNumber, event.target.value)}
          />
        </label>
      </form>
      {query.isLoading ? <p>Loading photographs…</p> : null}
      {query.error ? <p className="text-maroon-800">{query.error.message}</p> : null}
      {!query.isLoading && photos.length === 0 ? <p>No photographs in this filter yet.</p> : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo) => (
          <li key={photo.id}>
            <Link href={`/photo/${photo.id}`} className="block">
              <PhotoFrame id={photo.id} alt={photoAlt(photo)} />
              <p className="mt-2 text-sm">
                {photo.capture_year ?? "Undated"}
                {photo.batch_year ? ` · Batch ${photo.batch_year}` : ""}
                {photo.house ? ` · ${labelFor(PHOTO_HOUSES, photo.house)}` : ""}
                {photo.occasion ? ` · ${labelFor(OCCASIONS, photo.occasion)}` : ""}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {page.length === 24 ? (
        <Button
          variant="outline"
          onClick={() => {
            const last = page[page.length - 1];
            if (!last) return;
            setEarlier(photos);
            setCursor({ before: last.created_at, beforeId: last.id });
          }}
        >
          Load earlier photographs
        </Button>
      ) : null}
    </div>
  );
}

function photoAlt(photo: PhotoCard) {
  const year = photo.capture_year ? String(photo.capture_year) : "undated";
  return `School photograph, ${year}`;
}
