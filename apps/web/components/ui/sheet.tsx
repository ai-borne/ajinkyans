"use client";

import { useId, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { SectionTitle } from "./section-title";

/**
 * The one bottom sheet every pop-up uses. A modal <dialog> over the whole screen: a dimmed scrim that closes it when
 * tapped, and a panel that slides up from the bottom edge on a phone and sits in the middle on a wide screen. The title
 * and the close button stay in view, and so does a `footer`: only what is between them scrolls, and a keyboard can reach it to scroll it. Its rows
 * are as tall as what they hold (auto-rows-max), or a full sheet would squash a button to less than its words. Its
 * behaviour (history, Escape, focus, the page held still) is in view-models/use-sheet.ts; this only draws it.
 */
export function Sheet({
  open,
  onClose,
  dialogRef,
  title,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  title: string;
  /** What stays in view under what scrolls. */
  footer?: ReactNode;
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
        className="absolute flex max-h-[90dvh] flex-col border border-border-subtle bg-sheet pt-grid-1 text-text max-md:inset-x-0 max-md:bottom-0 max-md:rounded-t-2xl max-md:motion-safe:animate-sheet-up md:top-1/2 md:left-1/2 md:w-full md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:pt-grid-3"
      >
        <div data-sheet-handle="" aria-hidden="true" className="mx-auto mb-grid-2 h-1 w-10 shrink-0 rounded-full bg-border md:hidden" />
        <div className="flex shrink-0 items-center justify-between gap-grid-1 px-gutter pb-grid-1">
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
        <div
          data-sheet-body=""
          role="region"
          aria-labelledby={titleId}
          tabIndex={0}
          className={cn(
            "grid min-h-0 auto-rows-max grid-cols-1 gap-grid-2 overflow-y-auto px-gutter pt-grid-1 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset",
            footer ? "pb-grid-2" : "pb-sheet-safe md:rounded-b-2xl",
          )}
        >
          {children}
        </div>
        {footer ? <div className="shrink-0 border-t border-border-subtle px-gutter pt-grid-2 pb-sheet-safe">{footer}</div> : null}
      </div>
    </dialog>
  );
}
