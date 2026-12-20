"use client";

import type { ReactNode } from "react";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { GRID_GAP } from "@/lib/square-grid";
import { tileImageSize, type TileModel } from "@/view-models/archive-tiles";
import { cardDetailRows, type PhotoDetailRow } from "@/view-models/photo-details";
import type { ImagePhoto, PhotoImageUrls } from "@/view-models/photo-images";
import { useSquareGrid } from "@/view-models/use-square-grid";
import { ArchiveEmpty } from "./archive-empty";
import { ArchiveLightbox } from "./archive-lightbox";
import { ArchiveSkeleton } from "./archive-skeleton";
import { ArchiveTile } from "./archive-tile";
import { Button } from "./ui/button";

// A grid of equal squares, edge to edge on a phone, for the Feed, Batch, Me and the family link, and the viewer over it.
export function PhotographGallery({
  tiles,
  imagesFor,
  loading,
  error,
  empty,
  canLoadMore,
  openPhoto,
  detailHref,
  hasPrevious,
  hasNext,
  altFor,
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
  openPhoto: PhotoCard | null;
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  altFor: (photo: PhotoCard) => string;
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
  const { attach, grid } = useSquareGrid(tiles.length);
  const first = tiles.length === 0;
  return (
    <div className="grid gap-6">
      {error ? <p className="text-action">{error}</p> : null}
      <div ref={attach} data-grid-bleed="" className="bleed-x">
        {first ? null : (
          <ul
            className="grid"
            style={{ gridTemplateColumns: `repeat(${grid.columns}, ${grid.side}px)`, gridAutoRows: `${grid.side}px`, gap: GRID_GAP }}
          >
            {grid.rows.flatMap((row, rowIndex) =>
              row.map((index, columnIndex) => {
                const tile = tiles[index] as TileModel;
                return (
                  <ArchiveTile
                    key={tile.id}
                    photoId={tile.id}
                    url={tile.url}
                    size={tileImageSize(tile)}
                    placeholder={tile.placeholder}
                    alt={altFor(tile.photo)}
                    held={tile.held}
                    place={{ row: rowIndex + 1, column: columnIndex + 1 }}
                    onOpen={() => onOpen(tile.id)}
                  />
                );
              }),
            )}
          </ul>
        )}
      </div>
      {loading && first ? <ArchiveSkeleton /> : null}
      {!loading && first ? <ArchiveEmpty sentence={empty} /> : null}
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
