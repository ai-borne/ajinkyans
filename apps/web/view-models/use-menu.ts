"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

const STEPS: Record<string, (at: number, count: number) => number> = {
  ArrowDown: (at, count) => (at + 1) % count,
  ArrowUp: (at, count) => (at - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

/**
 * A small menu opened by a button. The focus goes to its first item, the arrow keys go round its items, and Escape closes it. While it
 * is open those keys are its own, so nothing behind it, such as the photo viewer, acts on them. When it closes, the focus is on its
 * button again, before whatever was chosen begins.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  function close() {
    buttonRef.current?.focus();
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    // Tab leaves the menu, and goes on from its button.
    if (event.key === "Tab") return close();
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      return close();
    }
    const all = items();
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    all[step(all.indexOf(document.activeElement as HTMLElement), all.length)]?.focus();
  }

  return {
    open,
    buttonRef,
    menuRef,
    toggle: () => (open ? close() : setOpen(true)),
    close,
    onKeyDown,
    choose: (act: () => void) => () => {
      close();
      act();
    },
  };
}
