"use client";

import { usePathname } from "next/navigation";
import { uploadFabHref } from "@/lib/upload-entry";

// Where the floating Add button leads, or null on any page but the Feed, where it is not shown.
export function useUploadFab(batchYear: number | null): string | null {
  return uploadFabHref(usePathname(), batchYear);
}
