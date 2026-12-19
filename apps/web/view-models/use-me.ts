"use client";

import { useEffect, useRef } from "react";
import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { useMyPhotos } from "./use-my-photos";
import { useSheet } from "./use-sheet";

// The Me tab: the member's own photographs and the upload sheet. When the sheet closes the list is read again from the
// newest, so whatever was just added shows at the top.
export function useMe(owner: MyPhotosOwner, startAdding: boolean) {
  const photos = useMyPhotos(owner);
  const sheet = useSheet({ initiallyOpen: startAdding });
  const wasOpen = useRef(sheet.open);
  const { refresh } = photos;

  useEffect(() => {
    if (wasOpen.current && !sheet.open) void refresh();
    wasOpen.current = sheet.open;
  }, [sheet.open, refresh]);

  return { photos, sheet };
}
