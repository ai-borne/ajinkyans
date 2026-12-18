"use client";

import { copy } from "@/content/copy";
import type { PlaceholderTone } from "@/lib/photo-placeholder";
import type { Size } from "@/lib/image-sizes";
import { cn } from "@/lib/utils";
import { useTileReveal } from "@/view-models/use-tile-reveal";
import { ArchiveCaption } from "./archive-caption";

// Tailwind finds a class only when it is written out in full, so each tone is spelled out here.
const toneClass: Record<PlaceholderTone, string> = {
  "placeholder-1": "bg-placeholder-1",
  "placeholder-2": "bg-placeholder-2",
  "placeholder-3": "bg-placeholder-3",
  "placeholder-4": "bg-placeholder-4",
  "placeholder-5": "bg-placeholder-5",
};

export function ArchiveTile({
  photoId,
  url,
  size,
  box,
  placeholder,
  alt,
  lines,
  held = false,
  onOpen,
}: {
  // Lets the photo viewer give the focus back to this tile when it closes.
  photoId?: string;
  url: string | null;
  // The picture's own width and height, which tell the browser its shape before it has arrived.
  size: Size;
  // The box the layout reserved for the tile. It never changes while the picture loads.
  box: Size;
  placeholder: PlaceholderTone;
  alt: string;
  lines?: readonly string[];
  // True while the photograph is held for review. The tile then says so on the picture.
  held?: boolean;
  onOpen: () => void;
}) {
  const { visible, fades, watch, onLoad, onError } = useTileReveal(url);
  return (
    <li className="shrink-0" style={{ width: box.width }}>
      <button
        type="button"
        data-photo-id={photoId}
        onClick={onOpen}
        aria-label={url ? undefined : held ? `${alt}. ${copy.archive.waitingForReview}` : alt}
        className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <span
          className={cn("relative block overflow-hidden rounded-md", toneClass[placeholder], !url && fades && "animate-pulse")}
          style={{ height: box.height }}
        >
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
                "h-full w-full object-contain",
                visible ? "opacity-100" : "opacity-0",
                fades && "transition-opacity duration-300 ease-out",
              )}
            />
          ) : null}
          {held ? (
            <span className="absolute left-grid-1 top-grid-1 rounded-md border border-border bg-surface-raised px-grid-1 text-small text-text">
              {copy.archive.waitingForReview}
            </span>
          ) : null}
        </span>
        {lines && lines.length > 0 ? <ArchiveCaption lines={lines} /> : null}
      </button>
    </li>
  );
}
