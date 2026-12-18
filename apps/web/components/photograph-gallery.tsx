"use client";

import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "@/view-models/photo-images";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveTile } from "./archive-tile";
import { ArchiveYearGroup } from "./archive-year-group";
import { Button } from "./ui/button";

export function PhotographGallery({
  groups,
  imagesFor,
  loading,
  error,
  empty,
  canLoadMore,
  openPhoto,
  detailHref,
  hasPrevious,
  hasNext,
  linesFor,
  captionsOnTile = false,
  altFor,
  onLoadMore,
  onOpen,
  onClose,
  onPrevious,
  onNext,
}: {
  groups: { year: number | null; photos: PhotoCard[] }[];
  imagesFor: (photo: ImagePhoto) => PhotoImageUrls;
  loading: boolean;
  error: string | null;
  empty: string;
  canLoadMore: boolean;
  openPhoto: PhotoCard | null;
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  linesFor: (photo: PhotoCard) => readonly string[];
  captionsOnTile?: boolean;
  altFor: (photo: PhotoCard) => string;
  onLoadMore: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="grid gap-6">
      {loading ? <p>{copy.archive.loading}</p> : null}
      {error ? <p className="text-maroon-800">{error}</p> : null}
      {!loading && groups.length === 0 ? <p>{empty}</p> : null}
      {groups.map((group) => (
        <ArchiveYearGroup
          key={group.year ?? "undated"}
          label={group.year == null ? copy.undated : String(group.year)}
          count={group.photos.length}
        >
          {group.photos.map((photo) => (
            <ArchiveTile
              key={photo.id}
              url={imagesFor(photo).thumb}
              size={TILE_SIZE}
              alt={altFor(photo)}
              lines={captionsOnTile ? linesFor(photo) : undefined}
              onOpen={() => onOpen(photo.id)}
            />
          ))}
        </ArchiveYearGroup>
      ))}
      {canLoadMore ? (
        <Button variant="outline" onClick={onLoadMore}>
          {copy.archive.loadMore}
        </Button>
      ) : null}
      {openPhoto ? (
        <ArchiveLightbox
          alt={altFor(openPhoto)}
          url={imagesFor(openPhoto).display}
          lines={linesFor(openPhoto)}
          detailHref={detailHref}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
          onClose={onClose}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      ) : null}
    </div>
  );
}
