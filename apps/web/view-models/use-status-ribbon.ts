"use client";

import { useSyncExternalStore } from "react";
import { useUploadDoor } from "@/components/upload-door";
import { bandLine, needsMember } from "@/lib/status-line";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { useOffline } from "./use-offline";

const onServer = () => NOTHING_SENDING;

/** What the band under the header says, or null when there is nothing to say, and the way to photographs that wait for the member. */
export function useStatusRibbon(): { line: string | null; onShow: (() => void) | null } {
  const offline = useOffline();
  const { open } = useUploadDoor();
  const upload = useSyncExternalStore(uploadStatus.watch, uploadStatus.now, onServer);
  return { line: bandLine({ offline, ...upload }), onShow: needsMember(upload) ? () => open(null) : null };
}
