"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useUploadDoor } from "@/components/upload-door";
import { isNearTop } from "@/lib/page-top";

/**
 * Reads a list again when photographs have been added while it is on screen, so they show at the top. Somebody who has scrolled down
 * keeps their place, and so does somebody looking at a photograph: every list is read again the next time it is opened (use-lists-changed.ts).
 */
export function useWhenAdded(readAgain: () => void, looking: boolean): void {
  const { added } = useUploadDoor();
  const seen = useRef(added);
  const show = useEffectEvent(() => {
    if (!looking && isNearTop()) readAgain();
  });
  useEffect(() => {
    if (seen.current !== added) show();
    seen.current = added;
  }, [added]);
}
