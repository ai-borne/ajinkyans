"use client";

import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/view-models/use-reduced-motion";

// Soft boxes in the place of the photographs while they load. They are only a hint of where photographs will be:
// a screen reader hears the one sentence, and the real tiles are laid out from each photograph's own size.
export function ArchiveSkeleton({ count = 6 }: { count?: number }) {
  const still = useReducedMotion();
  return (
    <div role="status">
      <p className="sr-only">{copy.archive.loading}</p>
      <div aria-hidden="true" className="grid grid-cols-2 gap-grid-1 sm:grid-cols-3">
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            data-skeleton-tile
            className={cn("aspect-[4/3] rounded-md bg-surface-sunken", !still && "animate-pulse")}
          />
        ))}
      </div>
    </div>
  );
}
