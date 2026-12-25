"use client";

import type { ReactNode } from "react";
import { PHOTO_BAR } from "@/lib/photo-place";
import { cn } from "@/lib/utils";
import { useTopBar } from "@/view-models/use-top-bar";

// The member's header with the band under it. Over photographs it stays at the top of the screen, out of the way while the member
// scrolls down. The strip behind it keeps a phone's clock readable meanwhile. A sheet is never drawn in here: whatever slides holds
// on to anything fixed inside it.
export function TopBar({ children }: { children: ReactNode }) {
  const { ref, stays, away } = useTopBar();
  return (
    <>
      {stays ? <div aria-hidden="true" className="notch-strip" /> : null}
      <div ref={ref} {...{ [PHOTO_BAR]: "" }} data-away={away ? "" : undefined} className={cn(stays && "top-bar")}>
        {children}
      </div>
    </>
  );
}
