"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { copy } from "@/content/copy";
import { useViewerDialog } from "@/view-models/use-viewer-dialog";
import { ArchiveCaption } from "./archive-caption";
import { Button } from "./ui/button";
import { ViewerStage } from "./viewer-stage";

// The photo viewer: the whole screen, near-black, so the photograph is what stands out.
// Closing is one step back in the browser's history, which the view-model handles (view-models/use-lightbox.ts).
export function ArchiveLightbox({
  photoId,
  alt,
  url,
  lines,
  detailHref,
  hasPrevious,
  hasNext,
  onClose,
  onPrevious,
  onNext,
}: {
  photoId: string;
  alt: string;
  url: string | null;
  lines: readonly string[];
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { dialogRef } = useViewerDialog(photoId);
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col overscroll-contain bg-viewer text-on-viewer outline-none"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex justify-end p-grid-1">
        <Button type="button" variant="viewer" aria-label={copy.archive.close} className="min-w-11 px-0" onClick={onClose}>
          <X aria-hidden="true" className="size-6" />
        </Button>
      </div>
      <ViewerStage
        key={photoId}
        url={url}
        alt={alt}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        onPrevious={onPrevious}
        onNext={onNext}
      />
      <div className="grid gap-grid-1 p-grid-2 pb-[max(var(--spacing-grid-2),env(safe-area-inset-bottom))]">
        <ArchiveCaption lines={lines} className="mt-0 text-on-viewer-muted" />
        <div className="flex items-center justify-between gap-grid-2">
          <Button
            type="button"
            variant="viewer"
            aria-label={copy.archive.previous}
            className="min-w-11 px-0"
            onClick={onPrevious}
            disabled={!hasPrevious}
          >
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Button>
          {detailHref ? (
            <Button variant="viewer" asChild>
              <Link href={detailHref}>{copy.archive.open}</Link>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="viewer"
            aria-label={copy.archive.next}
            className="min-w-11 px-0"
            onClick={onNext}
            disabled={!hasNext}
          >
            <ChevronRight aria-hidden="true" className="size-6" />
          </Button>
        </div>
      </div>
    </div>
  );
}
