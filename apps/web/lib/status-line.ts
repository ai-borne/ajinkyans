import { copy } from "@/content/copy";
import type { UploadStatus } from "./upload-status";

const words = copy.status;

/** What holds the photographs up, as the upload sheet says it too. Null when nothing does. */
export function statusLine({ offline, unsent, waiting, check }: { offline: boolean } & Pick<UploadStatus, "unsent" | "waiting" | "check">): string | null {
  if (offline) return unsent > 0 ? words.offlineUnsent(unsent) : words.offline;
  if (check) return words.check;
  return waiting ? words.waiting(unsent) : null;
}

/** Whether photographs wait for the member: for a check, or, now that nothing is on its way, for a look at them. */
export const needsMember = ({ check, unsent, stopped, refused }: UploadStatus): boolean => check || (unsent === 0 && stopped + refused > 0);

/** What the band under the header says, on whichever tab the member is. Null when there is nothing to say. */
export function bandLine({ offline, ...upload }: { offline: boolean } & UploadStatus): string | null {
  const { unsent, total, stopped, refused, kept } = upload;
  const line = statusLine({ offline, ...upload });
  if (needsMember(upload)) return [line, stopped > 0 && words.notSent(stopped), refused > 0 && copy.upload.leftOut(refused)].filter(Boolean).join(" ");
  if (line || unsent === 0) return line;
  const adding = words.adding(total - unsent + 1, total);
  return kept ? adding : `${adding}. ${words.keepOpen}`;
}
