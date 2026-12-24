"use client";

import { Clock, Images } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { PhotoPicture, type PictureProps } from "./photo-picture";

const badge = "absolute right-grid-1 inline-flex items-center justify-center rounded-full border border-border-subtle bg-surface-raised text-text";

// One square of the grid, for one post. The square's size and place come from the stylesheet, so they are known before the picture arrives.
// The picture fills the square, cropped at the edges. No words sit on or under it but the number of a post's photographs: the details are in the viewer.
export function ArchiveTile({
  photoId,
  held = false,
  count = 1,
  onOpen,
  ...picture
}: PictureProps & {
  // Lets the photo viewer give the focus back to this tile when it closes.
  photoId?: string;
  // True while the photograph is held for review. The tile then shows a small clock badge, and its name says so.
  held?: boolean;
  // How many photographs the post has. More than one, and the tile shows a small stack with the number, and its name says so.
  count?: number;
  onOpen: () => void;
}) {
  const { alt, url } = picture;
  const more = [count > 1 ? copy.post.photographs(count) : null, held ? copy.archive.waitingForReview : null].filter((words) => words != null);
  return (
    <li className="aspect-square min-h-0 overflow-hidden">
      <button
        type="button"
        data-photo-id={photoId}
        onClick={onOpen}
        aria-label={more.length > 0 ? copy.post.named([alt, ...more]) : url ? undefined : alt}
        className="block size-full clear-of-photo-bar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        <PhotoPicture {...picture} fit="cover">
          {held ? (
            <span data-held-badge="" className={cn(badge, "top-grid-1 size-grid-4")}>
              <Clock aria-hidden="true" className="size-5" />
            </span>
          ) : null}
          {count > 1 ? (
            <span data-stack-badge="" aria-hidden="true" className={cn(badge, "bottom-grid-1 gap-1 px-grid-1 text-small")}>
              <Images aria-hidden="true" className="size-4" />
              {count}
            </span>
          ) : null}
        </PhotoPicture>
      </button>
    </li>
  );
}
