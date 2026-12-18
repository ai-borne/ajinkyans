"use client";

import { ArchiveCaption } from "./archive-caption";

export function ArchiveTile({
  url,
  size,
  alt,
  lines,
  onOpen,
}: {
  url: string | null;
  size: { width: number; height: number };
  alt: string;
  lines?: readonly string[];
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={url ? undefined : alt}
        className="block w-full bg-cream-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon-800"
      >
        {url ? (
          <img
            src={url}
            alt={alt}
            width={size.width}
            height={size.height}
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] w-full rounded-md bg-cream-100 object-contain"
          />
        ) : (
          <div className="aspect-[4/3] animate-pulse rounded-md bg-cream-100" />
        )}
        {lines && lines.length > 0 ? <ArchiveCaption lines={lines} /> : null}
      </button>
    </li>
  );
}
