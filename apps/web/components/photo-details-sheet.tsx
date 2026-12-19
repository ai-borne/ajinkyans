import type { ReactNode, RefObject } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import type { PhotoDetailRow } from "@/view-models/photo-details";
import { PhotoDetailsList } from "./photo-details-list";
import { Sheet } from "./ui/sheet";

// The open photograph's details, in the one bottom sheet, over the viewer. Whatever a page lets the member do with
// the photograph (tag it, remove it, open its own page) comes after the details, and nothing at all when there is none.
export function PhotoDetailsSheet({
  open,
  onClose,
  dialogRef,
  rows,
  actions,
  detailHref,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  rows: readonly PhotoDetailRow[];
  actions?: ReactNode;
  detailHref: string | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} dialogRef={dialogRef} title={copy.photo.details}>
      <PhotoDetailsList rows={rows} />
      {actions || detailHref ? (
        <div data-details-actions="" className="grid gap-grid-2 border-t border-border pt-grid-2">
          {actions}
          {detailHref ? (
            <Link href={detailHref} className="inline-flex min-h-touch items-center text-base text-accent">
              {copy.archive.open}
            </Link>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
