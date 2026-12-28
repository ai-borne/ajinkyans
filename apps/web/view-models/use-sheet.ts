"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { holdPage } from "@/lib/page-hold";
import { stepBack, steppingBack } from "@/lib/step-back";

// The one thing a sheet writes into the browser's history: a marker that a sheet is open. Nothing about what is in it.
export const SHEET_HISTORY_KEY = "sheet";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function isSheetState(state: unknown): boolean {
  if (typeof state !== "object" || state === null || Array.isArray(state)) return false;
  return (state as Record<string, unknown>)[SHEET_HISTORY_KEY] === true;
}

/** True while a sheet is open over whatever else is on screen, such as the photo viewer. The sheet owns the keys then. */
export function sheetOnTop(): boolean {
  return isSheetState(window.history.state);
}

function controlsIn(element: HTMLElement): HTMLElement[] {
  return [...element.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

/**
 * A bottom sheet's state and what it owes the person using it. Opening adds one history entry holding only the marker,
 * so the back button, Escape, the close button and a tap on the dimmed page all take the same one step back and close
 * it. The focus goes into the sheet, stays there while it is open, and goes back to whatever opened it. The page
 * behind does not scroll. Built like the photo viewer's (use-lightbox.ts and use-viewer-dialog.ts).
 */
export function useSheet({ initiallyOpen = false }: { initiallyOpen?: boolean } = {}) {
  const [open, setOpen] = useState(initiallyOpen);
  const dialogRef = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const openRef = useRef(open);

  // Before it is drawn, so that a press at that very moment is not lost.
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  // A sheet opened by its address still gets its history entry, so back closes it instead of leaving the page.
  useEffect(() => {
    if (initiallyOpen && !isSheetState(window.history.state)) window.history.pushState({ [SHEET_HISTORY_KEY]: true }, "");
  }, [initiallyOpen]);

  const show = useCallback(() => {
    if (openRef.current) return;
    if (!isSheetState(window.history.state)) window.history.pushState({ [SHEET_HISTORY_KEY]: true }, "");
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    if (!openRef.current) return;
    // Going back closes the sheet through the popstate below. With no entry of ours to leave, close it directly.
    if (isSheetState(window.history.state)) stepBack();
    else setOpen(false);
  }, []);

  // For a sheet over every page (use-upload-host.ts), when a link in it has led to another one.
  const dismiss = useCallback(() => setOpen(false), []);

  useEffect(() => {
    function onPopState(event: PopStateEvent) {
      if (!isSheetState(event.state)) setOpen(false);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // While open: focus in, page still, Escape closes, Tab goes round the sheet's own controls. On close, focus back.
  useEffect(() => {
    if (!open) return;
    if (!opener.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      opener.current = document.activeElement;
    }
    const letGo = holdPage();
    const dialog = dialogRef.current;
    if (dialog) (controlsIn(dialog)[0] ?? dialog).focus();

    function onKeyDown(event: KeyboardEvent) {
      const sheet = dialogRef.current;
      if (event.key === "Escape") {
        // Already closing: this press is for whatever the sheet was over, such as the photo viewer.
        if (steppingBack()) return;
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !sheet) return;
      const controls = controlsIn(sheet);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      const inside = active instanceof Node && sheet.contains(active);
      if (!inside || (event.shiftKey && (active === first || active === sheet))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      letGo();
      opener.current?.focus();
      opener.current = null;
    };
  }, [open, close]);

  return { open, show, close, dismiss, dialogRef };
}
