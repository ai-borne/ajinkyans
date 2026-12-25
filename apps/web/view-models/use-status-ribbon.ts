"use client";

import { useSyncExternalStore } from "react";
import { statusLine } from "@/lib/status-line";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { useOffline } from "./use-offline";

const onServer = () => NOTHING_SENDING;

/** What the band under the header says, or null when there is nothing to say. */
export function useStatusRibbon(): string | null {
  const offline = useOffline();
  const upload = useSyncExternalStore(uploadStatus.watch, uploadStatus.now, onServer);
  return statusLine({ offline, ...upload });
}
