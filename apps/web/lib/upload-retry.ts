import { copy } from "@/content/copy";
import { isAddedRow, type ProgressRow } from "./upload-selection";

type Outcome = Pick<ProgressRow, "failure"> & { status: string };

// The one meaning of "can never be added as it is": it has its explanation, and is never sent again.
export function isRefusedRow(row: Outcome): boolean {
  return row.status === "error" && row.failure === "cannotWork";
}

const isSettledRow = (row: Outcome) => isAddedRow(row) || isRefusedRow(row);

// Which photographs still need sending: everything that is not already added and still can be.
export function pendingItems<T extends { id: string }>(items: readonly T[], rows: readonly ProgressRow[]): T[] {
  const settled = new Set(rows.filter(isSettledRow).map((row) => row.id));
  return items.filter((item) => !settled.has(item.id));
}

// A retry starts from the photographs that are settled. Failed and stuck rows are cleared and rewritten.
export function keepFinishedRows<T extends Outcome>(rows: readonly T[]): T[] {
  return rows.filter(isSettledRow);
}

/** The photographs that did not get through and can be tried again. */
export const retryable = <T extends Outcome>(rows: readonly T[]): T[] => rows.filter((row) => row.status === "error" && !isRefusedRow(row));

export function hasFailedRow(items: readonly { id: string }[], rows: readonly ProgressRow[]): boolean {
  const ids = new Set(items.map((item) => item.id));
  return retryable(rows).some((row) => ids.has(row.id));
}

// True once the last photograph left to send is gone and at least one was added.
export function nothingLeftToSend(
  items: readonly { id: string }[],
  rows: readonly ProgressRow[],
  addedCount: number,
): boolean {
  return addedCount > 0 && pendingItems(items, rows).length === 0;
}

// What everything on its way waits for, if anything. Without a line there is no check either.
function heldUpBy({ offline, check }: { offline: boolean; check: boolean }): string | null {
  if (offline) return copy.upload.waitingForLine;
  return check ? copy.upload.waitingForCheck : null;
}

export function submitLabel(input: {
  busy: boolean;
  offline: boolean;
  /** Nothing goes until the member has shown that a person is there. */
  check: boolean;
  items: readonly { id: string }[];
  rows: readonly ProgressRow[];
}): string {
  if (input.busy) return heldUpBy(input) ?? copy.upload.busy;
  const count = pendingItems(input.items, input.rows).length;
  return hasFailedRow(input.items, input.rows) ? copy.upload.retry(count) : copy.upload.submit(count);
}

// What is said beside a photograph on its way. `size` is what is sent for it, not known until it has been made ready.
export function sendingNote(photo: { offline: boolean; check: boolean; waiting: boolean; sent: number; size: number | undefined }): string {
  const held = heldUpBy(photo);
  if (held) return held;
  if (photo.waiting) return copy.upload.tryingAgain;
  return photo.size !== undefined && photo.sent >= photo.size ? copy.upload.checking : copy.upload.busy;
}

export function retryNotice(input: { failed: number; added: number }): string {
  const parts = [copy.upload.notAdded(input.failed)];
  if (input.added > 0) parts.push(copy.upload.keptAdded(input.added));
  parts.push(copy.upload.retryHint);
  return parts.join(" ");
}

// `added` counts every photograph the server accepted across all attempts, not only the latest one.
export function settleAttempt(input: { failed: number; added: number }): "retry" | "finish" | "stay" {
  if (input.failed > 0) return "retry";
  return input.added > 0 ? "finish" : "stay";
}
