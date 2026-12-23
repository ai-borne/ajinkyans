"use client";

import { useParams } from "next/navigation";
import { copy } from "@/content/copy";
import { uploadBatchPrefill } from "@/lib/upload-batch";

/** The title of the Batch page whose address is being opened, for the outline, which is drawn before the page is known. */
export function useBatchTitle(): string {
  const year = uploadBatchPrefill(useParams<{ year?: string }>()?.year);
  return year == null ? copy.nav.batch : copy.batch.title(year);
}
