"use client";

import type { ReactNode } from "react";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { tileImageSize, type TileModel } from "@/view-models/archive-tiles";
import { cardDetailRows, type PhotoDetailRow } from "@/view-models/photo-details";
import type { ImagePhoto, PhotoImageUrls } from "@/view-models/photo-images";
import { photoPosts } from "@/view-models/photo-posts";
import type { PhotoWords } from "@/view-models/photo-words";
import { useNearEnd } from "@/view-models/use-near-end";
import { usePhotoLayout } from "@/view-models/use-photo-layout";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveSkeleton } from "./archive-skeleton";
import { ArchiveTile } from "./archive-tile";
import { PhotoPostCard } from "./photo-post-card";
import { Button } from "./ui/button";

// The photographs of the Feed, Batch, Me and the family link, and the viewer over them: a grid of equal squares, edge to edge on a
// phone, or one whole photograph after another, as the member chose.
export function PhotographGallery({
  tiles,
  imagesFor,
  loading,
  error,
  empty,
  canLoadMore,
  moreFailed,
  openPhoto,
  detailHref,
  hasPrevious,
  hasNext,
  altFor,
  wordsFor,
  cardActionsFor,
  detailsFor = cardDetailRows,
  actionsFor,
  actionRowFor,
  onLike,
  onLoadMore,
  onOpen,
  onClose,
  onPrevious,
  onNext,
}: {
  tiles: readonly TileModel[];
  // Only the open photograph's larger picture comes from here. Every tile's own thumbnail is already on its tile.
  imagesFor: (photo: ImagePhoto) => PhotoImageUrls;
  loading: boolean;
  error: string | null;
  empty: string;
  canLoadMore: boolean;
  // The last try for more did not come through. The button then tries again.
  moreFailed: boolean;
  openPhoto: PhotoCard | null;
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  altFor: (photo: PhotoCard) => string;
  // The words under a photograph shown whole. The screen always says which: a family link's never name a member.
  wordsFor: (photo: PhotoCard) => PhotoWords;
  // What a member can do with a photograph shown whole. The family link gives nothing here.
  cardActionsFor?: (photo: PhotoCard) => ReactNode;
  // The open photograph's details. A batch family link gives only the photograph's own facts, never a member's name.
  detailsFor?: (photo: PhotoCard) => PhotoDetailRow[];
  // What a member can do with the open photograph, shown under its details. The family link gives nothing here.
  actionsFor?: (photo: PhotoCard) => ReactNode;
  // The viewer's action row (Like and Share) for the open photograph, and what a double tap on it does. The family
  // link gives neither.
  actionRowFor?: (photo: PhotoCard) => ReactNode;
  onLike?: (photo: PhotoCard) => void;
  onLoadMore: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const first = tiles.length === 0;
  const { layout } = usePhotoLayout();
  const end = useNearEnd({ ready: canLoadMore && !moreFailed, count: tiles.length, onNear: onLoadMore });
  return (
    <div className="grid gap-6">
      {error ? <p className="text-action">{error}</p> : null}
      {!first && layout === "single" ? (
        <ul className="photo-column">
          {photoPosts(tiles, imagesFor).map(({ id, photos }) => (
            <PhotoPostCard key={id} photos={photos} altFor={altFor} wordsFor={wordsFor} actionsFor={cardActionsFor} onOpen={onOpen} />
          ))}
        </ul>
      ) : null}
      {!first && layout === "grid" ? (
        <div data-grid-bleed="" className="photo-grid-room bleed-x">
          <ul className="photo-grid">
            {tiles.map((tile) => (
              <ArchiveTile
                key={tile.id}
                photoId={tile.id}
                url={tile.url}
                size={tileImageSize(tile)}
                placeholder={tile.placeholder}
                alt={altFor(tile.photo)}
                held={tile.held}
                onOpen={() => onOpen(tile.id)}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {loading && first ? <ArchiveSkeleton /> : null}
      {!loading && first ? <ArchiveEmpty sentence={empty} /> : null}
      {loading && !first ? <ArchiveSkeleton count={3} /> : null}
      {moreFailed ? (
        <p role="alert" className="text-error">
          {copy.archive.loadMoreFailed}
        </p>
      ) : null}
      {canLoadMore ? (
        <Button ref={end} variant="outline" onClick={onLoadMore}>
          {copy.archive.loadMore}
        </Button>
      ) : null}
      {openPhoto ? (
        <ArchiveLightbox
          photoId={openPhoto.id}
          alt={altFor(openPhoto)}
          url={imagesFor(openPhoto).display}
          details={detailsFor(openPhoto)}
          actions={actionsFor?.(openPhoto)}
          actionRow={actionRowFor?.(openPhoto)}
          onLike={onLike ? () => onLike(openPhoto) : undefined}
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
