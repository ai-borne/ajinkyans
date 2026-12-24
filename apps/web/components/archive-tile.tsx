"use client";

import { Clock } from "lucide-react";
import { copy } from "@/content/copy";
import { PhotoPicture, type PictureProps } from "./photo-picture";

// One square of the grid. The square's size and place come from the stylesheet, so they are known before the picture arrives.
// The picture fills the square, cropped at the edges. No words sit on or under it: the details are in the viewer.
export function ArchiveTile({
  photoId,
  held = false,
  onOpen,
  ...picture
}: PictureProps & {
  // Lets the photo viewer give the focus back to this tile when it closes.
  photoId?: string;
  // True while the photograph is held for review. The tile then shows a small clock badge, and its name says so.
  held?: boolean;
  onOpen: () => void;
}) {
  const { alt, url } = picture;
  return (
    <li className="aspect-square min-h-0 overflow-hidden">
      <button
        type="button"
        data-photo-id={photoId}
        onClick={onOpen}
        aria-label={held ? `${alt}. ${copy.archive.waitingForReview}` : url ? undefined : alt}
        className="block size-full clear-of-photo-bar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        <PhotoPicture {...picture} fit="cover">
          {held ? (
            <span
              data-held-badge=""
              className="absolute top-grid-1 right-grid-1 inline-flex size-grid-4 items-center justify-center rounded-full border border-border-subtle bg-surface-raised text-text"
            >
              <Clock aria-hidden="true" className="size-5" />
            </span>
          ) : null}
        </PhotoPicture>
      </button>
    </li>
  );
}
