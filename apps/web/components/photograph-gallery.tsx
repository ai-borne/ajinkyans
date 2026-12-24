"use client";

import type { ReactNode } from "react";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { tileImageSize, type TileModel } from "@/view-models/archive-tiles";
import { cardDetailRows, type PhotoDetailRow } from "@/view-models/photo-details";
import type { ImagePhoto, PhotoImageUrls } from "@/view-models/photo-images";
import { postCardModel, type WordsFor } from "@/view-models/post-card";
import { useLaidOut } from "@/view-models/use-laid-out";
import { useNearEnd } from "@/view-models/use-near-end";
import { usePhotoLayout } from "@/view-models/use-photo-layout";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveSkeleton } from "./archive-skeleton";
import { ArchiveTile } from "./archive-tile";
import { PostCard } from "./post-card";
import { Button } from "./ui/button";

// The posts of the Feed, Batch, Me and the family link, and the viewer over their photographs: a grid of equal squares, edge to edge
// on a phone, or one whole post after another, as the member chose.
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
  onReachPost,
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
  // The words around a post shown whole. The screen always says which: a family link's never name a member.
  wordsFor: WordsFor;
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
  // The member has gone on into a post, by its id, so the rest of its photographs are wanted.
  onReachPost: (postId: string) => void;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const first = tiles.length === 0;
  const { layout } = usePhotoLayout();
  // In the grid a post has one tile, so that is where the member comes back to from any of its photographs.
  const openTile = openPhoto && layout === "grid" ? tiles.find(({ post }) => post.photos.some(({ id }) => id === openPhoto.id)) : undefined;
  const end = useNearEnd({ ready: canLoadMore && !moreFailed, count: tiles.length, onNear: onLoadMore });
  const { box, laidOut } = useLaidOut(tiles.length);
  return (
    <div ref={box} className="grid gap-6">
      {error ? <p className="text-action">{error}</p> : null}
      {!first && layout === "single" ? (
        <ul className="photo-column">
          {tiles.map(({ id, post }) => (
            <PostCard
              key={id}
              post={postCardModel(post, imagesFor)}
              wordsFor={(photo) => wordsFor(post, photo)}
              altFor={altFor}
              actionsFor={cardActionsFor}
              onOpen={onOpen}
              onReach={() => onReachPost(id)}
            />
          ))}
        </ul>
      ) : null}
      {!first && layout === "grid" ? (
        <div data-grid-bleed="" className="photo-grid-room bleed-x">
          <ul className="photo-grid">
            {tiles.map((tile) => (
              <ArchiveTile
                key={tile.id}
                photoId={tile.photo.id}
                url={tile.url}
                size={tileImageSize(tile)}
                placeholder={tile.placeholder}
                alt={altFor(tile.photo)}
                held={tile.held}
                count={tile.count}
                onOpen={() => onOpen(tile.photo.id)}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {loading && first ? <ArchiveSkeleton /> : null}
      {!loading && first ? <ArchiveEmpty sentence={empty} /> : null}
      {!first && (loading || !laidOut) ? <ArchiveSkeleton count={3} /> : null}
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
          tileId={openTile?.photo.id ?? openPhoto.id}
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
