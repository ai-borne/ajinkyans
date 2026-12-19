"use client";

import { Clock } from "lucide-react";
import { copy } from "@/content/copy";
import type { PlaceholderTone } from "@/lib/photo-placeholder";
import type { Size } from "@/lib/image-sizes";
import { cn } from "@/lib/utils";
import { useTileReveal } from "@/view-models/use-tile-reveal";

// Tailwind finds a class only when it is written out in full, so each tone is spelled out here.
const toneClass: Record<PlaceholderTone, string> = {
  "placeholder-1": "bg-placeholder-1",
  "placeholder-2": "bg-placeholder-2",
  "placeholder-3": "bg-placeholder-3",
  "placeholder-4": "bg-placeholder-4",
  "placeholder-5": "bg-placeholder-5",
};

// One square of the grid. The square's size and place come from the grid, so it is known before the picture arrives.
// The picture fills the square, cropped at the edges. No words sit on or under it: the details are in the viewer.
export function ArchiveTile({
  photoId,
  url,
  size,
  placeholder,
  alt,
  held = false,
  place,
  onOpen,
}: {
  // Lets the photo viewer give the focus back to this tile when it closes.
  photoId?: string;
  url: string | null;
  // The picture's own width and height, which tell the browser its shape before it has arrived.
  size: Size;
  placeholder: PlaceholderTone;
  alt: string;
  // True while the photograph is held for review. The tile then shows a small clock badge, and its name says so.
  held?: boolean;
  // The square's row and column in the grid, counted from 1.
  place?: { row: number; column: number };
  onOpen: () => void;
}) {
  const { visible, fades, watch, onLoad, onError } = useTileReveal(url);
  return (
    <li className="aspect-square" style={place ? { gridRowStart: place.row, gridColumnStart: place.column } : undefined}>
      <button
        type="button"
        data-photo-id={photoId}
        onClick={onOpen}
        aria-label={held ? `${alt}. ${copy.archive.waitingForReview}` : url ? undefined : alt}
        className="block size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        <span className={cn("relative block size-full overflow-hidden", toneClass[placeholder], !url && fades && "animate-pulse")}>
          {url ? (
            <img
              ref={watch}
              src={url}
              alt={alt}
              width={size.width}
              height={size.height}
              loading="lazy"
              decoding="async"
              onLoad={onLoad}
              onError={onError}
              className={cn(
                "h-full w-full object-cover",
                visible ? "opacity-100" : "opacity-0",
                fades && "transition-opacity duration-300 ease-out",
              )}
            />
          ) : null}
          {held ? (
            <span
              data-held-badge=""
              className="absolute top-grid-1 right-grid-1 inline-flex size-grid-4 items-center justify-center rounded-full border border-border bg-surface-raised text-text"
            >
              <Clock aria-hidden="true" className="size-5" />
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}
