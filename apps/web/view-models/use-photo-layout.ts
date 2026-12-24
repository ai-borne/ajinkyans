"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_PHOTO_LAYOUT, type PhotoLayout } from "@/lib/photo-layout";
import { photoLayoutStore } from "@/lib/photo-layout-store";
import { placeKeeper, type PlaceKeeper } from "@/lib/photo-place";

export type PhotoLayoutChoice = { layout: PhotoLayout; choose: (layout: PhotoLayout) => void };

/** One choice for every list of photographs in the visit, so a screen opened next is laid out the same way. */
export const PhotoLayoutContext = createContext<PhotoLayoutChoice>({ layout: DEFAULT_PHOTO_LAYOUT, choose: () => undefined });

export const usePhotoLayout = () => useContext(PhotoLayoutContext);

/**
 * The choice itself, starting from the one the server read and drew. Choosing another lays the photographs out at once, keeps it
 * for the next visit, and leaves the member at the photograph they were looking at.
 */
export function usePhotoLayoutChoice(first: PhotoLayout): PhotoLayoutChoice {
  const [layout, setLayout] = useState(first);
  const place = useRef<PlaceKeeper | null>(null);
  const moving = useRef(false);

  // Safari forgets a cookie that a script has set after seven days, so each visit starts those days again.
  useEffect(() => {
    if (first !== DEFAULT_PHOTO_LAYOUT) void photoLayoutStore().write(first);
  }, [first]);

  // Before the browser draws the new layout, so nothing is seen to jump.
  useLayoutEffect(() => {
    if (!moving.current) return;
    moving.current = false;
    place.current?.restore();
  }, [layout]);

  const choose = useCallback(
    (next: PhotoLayout) => {
      if (next === layout) return;
      (place.current ??= placeKeeper()).note();
      moving.current = true;
      void photoLayoutStore().write(next);
      setLayout(next);
    },
    [layout],
  );

  return { layout, choose };
}
