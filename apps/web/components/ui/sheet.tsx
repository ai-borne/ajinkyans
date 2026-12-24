"use client";

import { useId, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { copy } from "@/content/copy";
import { SectionTitle } from "./section-title";

/**
 * The one bottom sheet every pop-up uses. A modal <dialog> over the whole screen: a dimmed scrim that closes it when
 * tapped, and a panel that slides up from the bottom edge on a phone and sits in the middle on a wide screen. Its
 * behaviour (history, Escape, focus, the page held still) is in view-models/use-sheet.ts; this only draws it.
 */
export function Sheet({
  open,
  onClose,
  dialogRef,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  if (!open) return null;
  return (
    <dialog
      open
      ref={dialogRef as RefObject<HTMLDialogElement | null>}
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-50 m-0 size-full max-h-none max-w-none border-0 bg-transparent p-0"
    >
      <div data-sheet-scrim="" aria-hidden="true" className="absolute inset-0 bg-scrim/60" onClick={onClose} />
      <div
        data-sheet-panel=""
        className="absolute grid grid-cols-1 max-h-[90dvh] gap-grid-2 overflow-y-auto border border-border-subtle bg-sheet px-gutter pt-grid-1 pb-sheet-safe text-text max-md:inset-x-0 max-md:bottom-0 max-md:rounded-t-2xl max-md:motion-safe:animate-sheet-up md:top-1/2 md:left-1/2 md:w-full md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:pt-grid-3"
      >
        <div data-sheet-handle="" aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-border md:hidden" />
        <div className="flex items-center justify-between gap-grid-1">
          <SectionTitle id={titleId} className="min-w-0">{title}</SectionTitle>
          <button
            type="button"
            aria-label={copy.nav.closeSheet}
            onClick={onClose}
            className="touch-target justify-center rounded-full text-text focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
          >
            <X aria-hidden="true" className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
