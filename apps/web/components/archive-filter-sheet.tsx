"use client";

import { copy } from "@/content/copy";
import type { useSheet } from "@/view-models/use-sheet";
import { ArchiveFilters } from "./archive-filters";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

type FilterChoices = React.ComponentProps<typeof ArchiveFilters>;

// The sheet that the top bar's Filter button opens.
export function ArchiveFilterSheet({
  sheet,
  activeFilters,
  onClear,
  ...choices
}: FilterChoices & { sheet: ReturnType<typeof useSheet>; activeFilters: number; onClear: () => void }) {
  return (
    <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.archive.filtersTitle}>
      <ArchiveFilters {...choices} />
      {/* On a phone each button takes half the width, or a row of its own once large letters make a word too long for half. */}
      <div className="flex flex-wrap justify-end gap-grid-2 max-md:*:min-w-min max-md:*:grow max-md:*:basis-[calc(50%_-_var(--spacing-grid-2)/2)] max-md:*:px-grid-1">
        <Button type="button" variant="outline" disabled={activeFilters === 0} onClick={onClear}>
          {copy.archive.clearFilters}
        </Button>
        <Button type="button" onClick={sheet.close}>
          {copy.archive.showPhotographs}
        </Button>
      </div>
    </Sheet>
  );
}
