"use client";

import { useEffect, useRef } from "react";
import { sheetOnTop } from "./use-sheet";

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Every tile marks itself with its photograph's id, so the viewer can give the focus back to the right one.
function tileFor(photoId: string): HTMLElement | null {
  for (const tile of document.querySelectorAll<HTMLElement>("[data-photo-id]")) {
    if (tile.dataset.photoId === photoId) return tile;
  }
  return null;
}

// What a full-screen dialog owes the person using it: the focus goes in when it opens and stays in while it is open,
// the page behind does not scroll, and the focus goes back to the photograph's tile when it closes.
export function useViewerDialog(photoId: string) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const latestPhoto = useRef(photoId);

  useEffect(() => {
    latestPhoto.current = photoId;
  }, [photoId]);

  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      // The tile of the photograph the viewer ended on, so the page does not jump back to where it opened.
      (tileFor(latestPhoto.current) ?? opener.current)?.focus();
    };
  }, []);

  // Tab and Shift+Tab go round the viewer's own controls. This also catches focus that has slipped out to the page.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      // A sheet over the viewer keeps Tab inside itself.
      if (event.key !== "Tab" || !dialog || sheetOnTop()) return;
      const controls = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      if (!inside || (event.shiftKey && (active === first || active === dialog))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return { dialogRef };
}
