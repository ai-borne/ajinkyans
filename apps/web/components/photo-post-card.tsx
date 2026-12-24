"use client";

import type { ReactNode } from "react";
import type { PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { PostPhoto } from "@/view-models/photo-posts";
import type { PhotoWords } from "@/view-models/photo-words";
import { PhotoPicture } from "./photo-picture";

type Drawn = {
  altFor: (photo: PhotoCard) => string;
  wordsFor: (photo: PhotoCard) => PhotoWords;
  actionsFor?: (photo: PhotoCard) => ReactNode;
  onOpen: (id: string) => void;
};

// One photograph, whole, then its words, then what can be done with it. Its box has the photograph's own shape from the start, and
// is never taller than a screen has room for: a tall photograph then keeps its shape, with soft colour at its sides.
function WholePhotograph({ item, altFor, wordsFor, actionsFor, onOpen }: Drawn & { item: PostPhoto }) {
  const { id, photo, held, url, size, placeholder } = item;
  const alt = altFor(photo);
  const { byline, caption } = wordsFor(photo);
  const actions = actionsFor?.(photo);
  return (
    <div className="grid gap-grid-1">
      <div className="bleed-x">
        <button
          type="button"
          data-photo-id={id}
          onClick={() => onOpen(id)}
          aria-label={url ? undefined : alt}
          style={{ aspectRatio: `${size.width} / ${size.height}` }}
          className="block max-h-whole-photo w-full clear-of-photo-bar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          <PhotoPicture url={url} size={size} placeholder={placeholder} alt={alt} fit="contain" />
        </button>
      </div>
      {byline ? <p className="wrap-anywhere font-medium text-text">{byline}</p> : null}
      {caption ? <p className="wrap-anywhere text-text">{caption}</p> : null}
      {held ? <p className="text-text-muted">{copy.archive.waitingForReview}</p> : null}
      {actions}
    </div>
  );
}

// A card in the list of whole photographs. It is given a list and draws every photograph in it, each with its own words and its
// own Like, so photographs added together can share a card without the card changing.
export function PhotoPostCard({ photos, ...drawn }: Drawn & { photos: readonly PostPhoto[] }) {
  return (
    <li className="grid gap-grid-3">
      {photos.map((item) => (
        <WholePhotograph key={item.id} item={item} {...drawn} />
      ))}
    </li>
  );
}
