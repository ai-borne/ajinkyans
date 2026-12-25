"use client";

import type { MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { useUploadDoor } from "@/components/upload-door";
import { uploadFab } from "@/lib/upload-entry";

/** The floating Add button on this page, or null where there is none. Which pages have it is decided in lib/upload-entry.ts. */
export function useUploadFab(): { href: string; onClick: (event: MouseEvent) => void } | null {
  const { choose } = useUploadDoor();
  const fab = uploadFab(usePathname());
  if (!fab) return null;
  return {
    href: fab.href,
    onClick: (event) => {
      event.preventDefault();
      choose(fab.batchYear);
    },
  };
}
