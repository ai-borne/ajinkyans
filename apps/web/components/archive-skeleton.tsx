"use client";

import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/view-models/use-reduced-motion";

// Soft squares in the place of the photographs while they load, set on the photographs' own grid. They are only a hint of
// where photographs will be: a screen reader hears the one sentence.
export function ArchiveSkeleton({ count = 6 }: { count?: number }) {
  const still = useReducedMotion();
  return (
    <div role="status">
      <p className="sr-only">{copy.archive.loading}</p>
      <div aria-hidden="true" className="photo-grid-room bleed-x">
        <div className="photo-grid">
          {Array.from({ length: count }, (_, index) => (
            <div key={index} data-skeleton-tile className={cn("aspect-square bg-surface-sunken", !still && "animate-pulse")} />
          ))}
        </div>
      </div>
    </div>
  );
}
