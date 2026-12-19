"use client";

import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { tileImageSize, type TileGroup } from "@/view-models/archive-tiles";
import type { ImagePhoto, PhotoImageUrls } from "@/view-models/photo-images";
import { useGalleryLayout } from "@/view-models/use-gallery-layout";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveSkeleton } from "./archive-skeleton";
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
  headings = true,
  altFor,
  onLoadMore,
  onOpen,
  onClose,
  onPrevious,
  onNext,
}: {
  groups: TileGroup[];
  // Only the open photograph's larger picture comes from here. Every tile's own thumbnail is already on its tile.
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
  // Year headings over each group. Me lists in the order things were posted, so it has none.
  headings?: boolean;
  altFor: (photo: PhotoCard) => string;
  onLoadMore: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { attach, groups: placed } = useGalleryLayout(groups);
  const first = groups.length === 0;
  return (
    <div ref={attach} className="grid gap-6">
      {error ? <p className="text-action">{error}</p> : null}
      {loading && first ? <ArchiveSkeleton /> : null}
      {!loading && first ? <ArchiveEmpty sentence={empty} /> : null}
      {placed.map((group) => (
        <ArchiveYearGroup key={group.year ?? "undated"} label={headings ? (group.year == null ? copy.undated : String(group.year)) : undefined}>
          {group.tiles.map(({ tile, box }) => (
            <ArchiveTile
              key={tile.id}
              photoId={tile.id}
              url={tile.url}
              size={tileImageSize(tile)}
              box={box}
              placeholder={tile.placeholder}
              alt={altFor(tile.photo)}
              lines={captionsOnTile ? linesFor(tile.photo) : undefined}
              held={tile.held}
              onOpen={() => onOpen(tile.id)}
            />
          ))}
        </ArchiveYearGroup>
      ))}
      {loading && !first ? <ArchiveSkeleton count={3} /> : null}
      {canLoadMore ? (
        <Button variant="outline" onClick={onLoadMore}>
          {copy.archive.loadMore}
        </Button>
      ) : null}
      {openPhoto ? (
        <ArchiveLightbox
          photoId={openPhoto.id}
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
