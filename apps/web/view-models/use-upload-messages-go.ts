"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { whenHeld } from "@/lib/page-hold";
import { letUploadMessagesGo } from "@/lib/upload-message";

/** A message about an upload is for the page it came on. It goes when the member leaves that page, or opens a sheet or a photograph over it. */
export function useUploadMessagesGo(): void {
  const pathname = usePathname();
  useEffect(() => letUploadMessagesGo, [pathname]);
  useEffect(() => whenHeld(letUploadMessagesGo), []);
}
