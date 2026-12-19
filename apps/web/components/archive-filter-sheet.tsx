"use client";

import { SlidersHorizontal } from "lucide-react";
import { copy } from "@/content/copy";
import { useSheet } from "@/view-models/use-sheet";
import { ArchiveFilters } from "./archive-filters";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

type FilterChoices = React.ComponentProps<typeof ArchiveFilters>;

// The Filter button in the page's header and the sheet it opens. The button shows how many filters are on.
export function ArchiveFilterSheet({
  activeFilters,
  onClear,
  ...choices
}: FilterChoices & { activeFilters: number; onClear: () => void }) {
  const sheet = useSheet();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-label={activeFilters > 0 ? copy.archive.filterActive(activeFilters) : copy.archive.filter}
        onClick={sheet.show}
      >
        <SlidersHorizontal aria-hidden="true" className="size-5" />
        {copy.archive.filter}
        {activeFilters > 0 ? (
          <span
            aria-hidden="true"
            className="inline-flex h-badge min-w-badge items-center justify-center rounded-full bg-badge px-1 text-small leading-none font-medium text-on-badge"
          >
            {activeFilters}
          </span>
        ) : null}
      </Button>
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.archive.filtersTitle}>
        <ArchiveFilters {...choices} />
        <div className="flex flex-wrap justify-end gap-grid-2">
          <Button type="button" variant="outline" disabled={activeFilters === 0} onClick={onClear}>
            {copy.archive.clearFilters}
          </Button>
          <Button type="button" onClick={sheet.close}>
            {copy.archive.showPhotographs}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
