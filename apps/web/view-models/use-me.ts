"use client";

import { useEffect } from "react";
import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { useUploadDoor } from "@/components/upload-door";
import type { AddRequest } from "@/lib/upload-entry";
import { useMyPhotos } from "./use-my-photos";
import { useWhenAdded } from "./use-when-added";

/** The Me tab: the member's own photographs. The upload is the member layout's, and is opened here when Me's address asks for it. */
export function useMe(owner: MyPhotosOwner, add: AddRequest) {
  const photos = useMyPhotos(owner);
  useWhenAdded(() => void photos.refresh(), photos.openPhoto != null);

  const { open } = useUploadDoor();
  useEffect(() => {
    if (add.open) open(add.batchYear);
  }, [add.open, add.batchYear, open]);

  return photos;
}
