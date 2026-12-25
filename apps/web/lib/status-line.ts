import { copy } from "@/content/copy";
import type { UploadStatus } from "./upload-status";

const words = copy.status;

/** What holds the photographs up, as the upload sheet says it too. Null when nothing does. */
export function statusLine({ offline, unsent, waiting }: { offline: boolean } & Pick<UploadStatus, "unsent" | "waiting">): string | null {
  if (offline) return unsent > 0 ? words.offlineUnsent(unsent) : words.offline;
  return waiting ? words.waiting(unsent) : null;
}

/** What the band under the header says, on whichever tab the member is. Null when there is nothing to say. */
export function bandLine({ offline, ...upload }: { offline: boolean } & UploadStatus): string | null {
  const { unsent, total, stopped, kept } = upload;
  const line = statusLine({ offline, ...upload });
  if (unsent === 0 && stopped > 0) return [line, words.notSent(stopped)].filter(Boolean).join(" ");
  if (line || unsent === 0) return line;
  const adding = words.adding(total - unsent + 1, total);
  return kept ? adding : `${adding}. ${words.keepOpen}`;
}
