"use client";

import { useState } from "react";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { UPLOAD_NEWS_SHOWN_MS, uploadMessagePlace } from "@/lib/upload-message";

/** Tells the member that school numbers were not saved: once for each post, since they were typed once for the whole of it. */
export function useTagsNotice(): (postKey: string, sheetOpen: boolean) => void {
  const [told] = useState(() => new Set<string>());
  return (postKey, sheetOpen) => {
    if (told.has(postKey)) return;
    told.add(postKey);
    toast.error(copy.upload.tagsNotSaved, { duration: UPLOAD_NEWS_SHOWN_MS, ...uploadMessagePlace(sheetOpen) });
  };
}
