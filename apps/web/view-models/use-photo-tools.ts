"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUTS } from "@/lib/photo-layout";
import { photoPage } from "@/lib/photo-screen";
import { usePhotoLayout } from "./use-photo-layout";

/** What a screen of photographs tells the top bar: whether there is anything to lay out or share, how many filters are on, and what to open. */
type Offer = { shown: boolean; filters: number; onShare: () => void; onFilter?: () => void };

/** What the screen now open has said, or null until it has. */
export const PhotoToolsContext = createContext<Offer | null>(null);
/** Where a screen says it. Apart from the other, so saying something does not draw the screen again. */
export const OfferPhotoToolsContext = createContext<(offer: Offer | null) => void>(() => undefined);

/** The one place both sides meet: around the header and the page (components/photo-tools-room.tsx). */
export const usePhotoToolsRoom = () => useState<Offer | null>(null);

/** A screen of photographs says what the top bar's buttons do on it, for as long as it is open. */
export function useOfferPhotoTools({ shown, filters, onShare, onFilter }: Offer): void {
  const offer = useContext(OfferPhotoToolsContext);
  const latest = useRef({ onShare, onFilter });
  useEffect(() => {
    latest.current = { onShare, onFilter };
  });
  // Before the browser draws, so the buttons are never seen to change.
  useLayoutEffect(() => {
    offer({ shown, filters, onShare: () => latest.current.onShare(), onFilter: () => latest.current.onFilter?.() });
    return () => offer(null);
  }, [offer, shown, filters]);
}

export type PhotoTool = {
  id: "grid" | "single" | "filter" | "share";
  /** Its whole name, and the word beside the icon where there is room for one. */
  name: string;
  word: string;
  on: boolean;
  /** Missing until the screen is here to answer. */
  onPress?: () => void;
};

/**
 * The top bar's buttons for the screen that is open, worked out from its address, so they are in the server's own page: the other
 * layout, Filter where there are filters, and Share. And the batch, on a Batch page, whose own title is only heard.
 */
export function usePhotoTools(): { title: string | null; tools: PhotoTool[] } {
  const page = photoPage(usePathname());
  const offer = useContext(PhotoToolsContext);
  const { layout, choose } = usePhotoLayout();
  if (!page) return { title: null, tools: [] };
  const title = page.batchYear == null ? null : copy.batch.title(page.batchYear);
  if (offer?.shown === false) return { title, tools: [] };
  const other = PHOTO_LAYOUTS.find((one) => one !== layout)!;
  const word = copy.archive.layouts[other];
  const filters = offer?.filters ?? 0;
  return {
    title,
    tools: [
      { id: other, name: copy.archive.showAs(word), word, on: false, onPress: () => choose(other) },
      ...(page.filters
        ? [{ id: "filter" as const, name: filters > 0 ? copy.archive.filterActive(filters) : copy.archive.filter, word: copy.archive.filter, on: filters > 0, onPress: offer?.onFilter }]
        : []),
      { id: "share", name: copy.share.open, word: copy.share.open, on: false, onPress: offer?.onShare },
    ],
  };
}
