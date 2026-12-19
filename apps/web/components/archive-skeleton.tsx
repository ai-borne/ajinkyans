"use client";

import { copy } from "@/content/copy";
import { GRID_COLUMNS, GRID_GAP } from "@/lib/square-grid";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/view-models/use-reduced-motion";

// Soft squares in the place of the photographs while they load, set like the grid on a phone. They are only a hint of
// where photographs will be: a screen reader hears the one sentence.
export function ArchiveSkeleton({ count = 6 }: { count?: number }) {
  const still = useReducedMotion();
  return (
    <div role="status">
      <p className="sr-only">{copy.archive.loading}</p>
      <div
        aria-hidden="true"
        className="bleed-x grid"
        style={{ gridTemplateColumns: `repeat(${GRID_COLUMNS[0]!.columns}, minmax(0, 1fr))`, gap: GRID_GAP }}
      >
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            data-skeleton-tile
            className={cn("aspect-square bg-surface-sunken", !still && "animate-pulse")}
          />
        ))}
      </div>
    </div>
  );
}
