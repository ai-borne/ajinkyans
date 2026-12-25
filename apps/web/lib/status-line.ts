import { copy } from "@/content/copy";
import type { UploadStatus } from "./upload-status";

/** What the band under the header says, and the upload sheet too. Null when all is well. */
export function statusLine({ offline, unsent, waiting }: { offline: boolean } & UploadStatus): string | null {
  if (offline) return unsent > 0 ? copy.status.offlineUnsent(unsent) : copy.status.offline;
  return waiting ? copy.status.waiting(unsent) : null;
}
