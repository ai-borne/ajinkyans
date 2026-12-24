"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Info, X } from "lucide-react";
import { copy } from "@/content/copy";
import type { PhotoDetailRow } from "@/view-models/photo-details";
import { useSheet } from "@/view-models/use-sheet";
import { useViewerDialog } from "@/view-models/use-viewer-dialog";
import { PhotoDetailsSheet } from "./photo-details-sheet";
import { Button } from "./ui/button";
import { ViewerStage } from "./viewer-stage";

// The photo viewer: the whole screen, near-black, so the photograph is what stands out. Its details are one tap away
// in a sheet, never over the picture. Closing is one step back in the browser's history, which the view-model handles
// (view-models/use-lightbox.ts); the details sheet adds one step of its own, so back closes the sheet first. The action
// row (Like and Share) and what a double tap does are handed in by the screen (neither on the family view), and the
// Share sheet works the same way.
export function ArchiveLightbox({
  photoId,
  tileId = photoId,
  alt,
  url,
  details,
  actions,
  actionRow,
  onLike,
  detailHref,
  hasPrevious,
  hasNext,
  onClose,
  onPrevious,
  onNext,
}: {
  photoId: string;
  // The photograph whose tile the focus goes back to on the page, when the open one has no tile of its own.
  tileId?: string;
  alt: string;
  url: string | null;
  details: readonly PhotoDetailRow[];
  actions?: ReactNode;
  actionRow?: ReactNode;
  onLike?: () => void;
  detailHref: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { dialogRef } = useViewerDialog(tileId);
  const sheet = useSheet();
  return (
    <>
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
          <Button type="button" variant="viewer" aria-label={copy.archive.close} className="px-0" onClick={onClose}>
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
          onDoubleTap={onLike}
        />
        {actionRow ? <div className="flex justify-center px-gutter pt-grid-2">{actionRow}</div> : null}
        <div className="flex items-center justify-between gap-grid-1 px-gutter pt-grid-2 pb-[max(var(--spacing-grid-2),env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="viewer"
            aria-label={copy.archive.previous}
            className="px-0"
            onClick={onPrevious}
            disabled={!hasPrevious}
          >
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Button>
          <Button type="button" variant="viewer" onClick={sheet.show}>
            <Info aria-hidden="true" className="size-5" />
            {copy.photo.details}
          </Button>
          <Button
            type="button"
            variant="viewer"
            aria-label={copy.archive.next}
            className="px-0"
            onClick={onNext}
            disabled={!hasNext}
          >
            <ChevronRight aria-hidden="true" className="size-6" />
          </Button>
        </div>
      </div>
      <PhotoDetailsSheet
        open={sheet.open}
        onClose={sheet.close}
        dialogRef={sheet.dialogRef}
        rows={details}
        actions={actions}
        detailHref={detailHref}
      />
    </>
  );
}
