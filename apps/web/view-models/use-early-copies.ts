"use client";

import { useEffect, useState, type RefObject } from "react";
import { captureDayOf } from "@/lib/capture-day";
import { resizePhoto } from "@/lib/photo-resizer";
import { createEarlyCopies, notBeforePost } from "./early-copies";
import type { UploadQueue } from "./use-upload-queue";

/**
 * Makes a photograph ready before Post when its tile says that the phone cannot draw it (early-copies.ts), for as long as it is in the list
 * and the member is on the member pages.
 */
export function useEarlyCopies({ items, rows, showCopy }: Pick<UploadQueue, "items" | "rows" | "showCopy">, busyRef: Readonly<RefObject<boolean>>) {
  const [early] = useState(() =>
    createEarlyCopies({ resize: resizePhoto, captureDay: (file) => captureDayOf(file, { ready: notBeforePost }), show: showCopy }),
  );
  useEffect(() => early.keepOnly(items.map(({ id }) => id)), [early, items]);
  useEffect(() => early.clear, [early]);

  // A tile is drawn again each time the sheet is opened, and says so again. From Post on, the sending makes its photograph ready.
  function onCannotDraw(id: string) {
    const item = items.find((one) => one.id === id);
    if (item && !busyRef.current && !rows.some((row) => row.id === id)) early.prepare(item);
  }

  return { early, onCannotDraw };
}
