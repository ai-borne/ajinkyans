"use client";

import type { ReactNode } from "react";
import { Flag, Info } from "lucide-react";
import { copy } from "@/content/copy";
import type { PhotoDetailRow } from "@/view-models/photo-details";
import type { PostEdges } from "@/view-models/post-photos";
import { useReducedMotion } from "@/view-models/use-reduced-motion";
import { useSheet } from "@/view-models/use-sheet";
import { useViewer } from "@/view-models/use-viewer";
import { useViewerDialog } from "@/view-models/use-viewer-dialog";
import type { ViewerPhoto } from "@/view-models/viewer-photo";
import { PhotoDetailsSheet } from "./photo-details-sheet";
import { ViewerControls } from "./viewer-controls";
import { ViewerMenu } from "./viewer-menu";
import { ViewerStage } from "./viewer-stage";

const NO_EDGES: PostEdges = { previous: false, next: false };

/** Draws the menu with Report in it, and holds the sheet that Report opens. */
export type WithReport = (menu: (onReport?: () => void) => ReactNode) => ReactNode;

// The photo viewer: the whole screen, near-black, with the photograph over all of it and the controls over that until a tap sends them
// away. Closing is one step back in the browser's history, which the view-model handles (view-models/use-lightbox.ts); the details
// sheet adds one step of its own, so back closes the sheet first. What a member can do (the action row, a double tap, Report) is
// handed in by the screen; the family view hands in none of it.
export function ArchiveLightbox({
  photo,
  previous,
  next,
  edges = NO_EDGES,
  tileId = photo.id,
  place,
  byline,
  caption,
  details,
  actions,
  actionRow,
  onLike,
  withReport = (menu) => menu(),
  detailHref,
  onClose,
  onPrevious,
  onNext,
}: {
  photo: ViewerPhoto;
  previous: ViewerPhoto | null;
  next: ViewerPhoto | null;
  // Where going on leaves the open post for another.
  edges?: PostEdges;
  // The photograph whose tile the focus goes back to on the page, when the open one has no tile of its own.
  tileId?: string;
  place: { position: number; count: number } | null;
  byline: string;
  caption: string | null;
  details: readonly PhotoDetailRow[];
  actions?: ReactNode;
  actionRow?: ReactNode;
  onLike?: () => void;
  withReport?: WithReport;
  detailHref: string | null;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { dialogRef } = useViewerDialog(tileId);
  const sheet = useSheet();
  const still = useReducedMotion();
  const viewer = useViewer({ photo, previous, next, onPrevious, onNext, onLike });
  const menu = (onReport?: () => void) => (
    <ViewerMenu
      items={[
        { label: copy.photo.details, icon: Info, onSelect: sheet.show },
        ...(onReport ? [{ label: copy.report.open, icon: Flag, onSelect: onReport }] : []),
      ]}
    />
  );
  return (
    <>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={photo.alt}
        tabIndex={-1}
        data-controls={viewer.controlsShown ? "shown" : "hidden"}
        className="fixed inset-0 z-50 overscroll-contain bg-viewer text-base text-on-viewer outline-none"
      >
        <ViewerStage viewer={viewer} photo={photo} previous={previous} next={next} edges={edges} still={still} />
        <ViewerControls
          viewer={viewer}
          still={still}
          alt={photo.alt}
          place={place}
          menu={withReport(menu)}
          byline={byline}
          caption={caption}
          actionRow={actionRow}
          hasPrevious={previous != null}
          hasNext={next != null}
          onClose={onClose}
          onPrevious={onPrevious}
          onNext={onNext}
        />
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
