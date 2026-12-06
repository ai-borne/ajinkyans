"use client";

import Link from "next/link";
import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { photoAlt, photoCaption, useArchive } from "@/view-models/use-archive";
import { PhotoFrame } from "./photo-frame";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const selectClass = "h-10 rounded-md border border-maroon-800/20 bg-white px-3";

export function ArchiveBrowser({ presetBatch }: { presetBatch?: number }) {
  const archive = useArchive(presetBatch);
  if (!archive.client) return <p>{copy.archive.missingKeys}</p>;

  return (
    <div className="grid gap-6">
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => event.preventDefault()}>
        <label className="grid gap-1 text-sm">
          {copy.archive.decade}
          <select className={selectClass} value={archive.decade} onChange={(event) => archive.setDecade(event.target.value)}>
            <option value="">{copy.any}</option>
            {archive.decades.map((value) => (
              <option key={value} value={value}>
                {value}s
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {copy.archive.batch}
          <Input inputMode="numeric" value={archive.batch} disabled={archive.lockedBatch} onChange={(event) => archive.setBatch(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          {copy.archive.house}
          <select className={selectClass} value={archive.house} onChange={(event) => archive.setHouse(event.target.value)}>
            <option value="">{copy.any}</option>
            {PHOTO_HOUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {copy.archive.occasion}
          <select className={selectClass} value={archive.occasion} onChange={(event) => archive.setOccasion(event.target.value)}>
            <option value="">{copy.any}</option>
            {OCCASIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {copy.archive.schoolNumber}
          <Input inputMode="numeric" value={archive.schoolNumber} onChange={(event) => archive.setSchoolNumber(event.target.value)} />
        </label>
      </form>
      {archive.loading ? <p>{copy.archive.loading}</p> : null}
      {archive.error ? <p className="text-maroon-800">{archive.error}</p> : null}
      {!archive.loading && archive.photos.length === 0 ? <p>{copy.archive.empty}</p> : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {archive.photos.map((photo) => (
          <li key={photo.id}>
            <Link href={`/photo/${photo.id}`} className="block">
              <PhotoFrame id={photo.id} alt={photoAlt(photo)} />
              <p className="mt-2 text-sm">{photoCaption(photo)}</p>
            </Link>
          </li>
        ))}
      </ul>
      {archive.canLoadEarlier ? (
        <Button variant="outline" onClick={archive.loadEarlier}>
          {copy.archive.loadEarlier}
        </Button>
      ) : null}
    </div>
  );
}
