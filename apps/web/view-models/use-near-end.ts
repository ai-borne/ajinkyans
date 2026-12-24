"use client";

import { useEffect, useRef, type RefObject } from "react";
import { connection, mayFetchAhead } from "@/lib/connection";
import { watchNearEnd } from "@/lib/near-end";

/**
 * Shows a list's next page before the member reaches the end. Give the ref to the "Load more" button, which stands at the end
 * and still works by itself. `count` is how many the list shows: the end is looked at again after every page, since a short
 * page may leave it in sight. On a line where the member is better asked first, nothing happens until the button is pressed.
 */
export function useNearEnd({ ready, count, onNear }: { ready: boolean; count: number; onNear: () => void }): RefObject<HTMLButtonElement | null> {
  const end = useRef<HTMLButtonElement | null>(null);
  const latest = useRef(onNear);
  useEffect(() => {
    latest.current = onNear;
  });
  useEffect(() => {
    if (!ready || !end.current || !mayFetchAhead(connection())) return;
    return watchNearEnd(end.current, () => latest.current());
  }, [ready, count]);
  return end;
}
