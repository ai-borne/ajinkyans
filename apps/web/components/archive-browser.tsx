"use client";

import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { photoAlt, photoCaption, useArchive } from "@/view-models/use-archive";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveTile } from "./archive-tile";
import { ArchiveYearGroup } from "./archive-year-group";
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
      {!archive.loading && archive.groups.length === 0 ? <p>{copy.archive.empty}</p> : null}
      {archive.groups.map((group) => (
        <ArchiveYearGroup key={group.year ?? "undated"} label={group.year == null ? copy.undated : String(group.year)}>
          {group.photos.map((photo) => (
            <ArchiveTile
              key={photo.id}
              url={archive.urls[photo.id] ?? null}
              alt={photoAlt(photo)}
              caption={photoCaption(photo)}
              onOpen={() => archive.openPhotograph(photo.id)}
            />
          ))}
        </ArchiveYearGroup>
      ))}
      {archive.canLoadMore ? (
        <Button variant="outline" onClick={archive.loadMore}>
          {copy.archive.loadMore}
        </Button>
      ) : null}
      {archive.openPhoto ? (
        <ArchiveLightbox
          alt={photoAlt(archive.openPhoto)}
          url={archive.urls[archive.openPhoto.id] ?? null}
          caption={photoCaption(archive.openPhoto)}
          detailHref={`/photo/${archive.openPhoto.id}`}
          hasPrevious={archive.hasPrevious}
          hasNext={archive.hasNext}
          onClose={archive.closePhotograph}
          onPrevious={archive.previousPhotograph}
          onNext={archive.nextPhotograph}
        />
      ) : null}
    </div>
  );
}
