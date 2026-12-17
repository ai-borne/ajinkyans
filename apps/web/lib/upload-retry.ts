import { copy } from "@/content/copy";
import type { ProgressRow } from "./upload-selection";

// Which photographs still need sending: everything that is not already added.
export function pendingItems<T extends { id: string }>(items: readonly T[], rows: readonly ProgressRow[]): T[] {
  const added = new Set(rows.filter((row) => row.status === "done").map((row) => row.id));
  return items.filter((item) => !added.has(item.id));
}

// A retry starts from the added photographs only. Failed and stuck rows are cleared and rewritten.
export function keepFinishedRows<T extends { status: string }>(rows: readonly T[]): T[] {
  return rows.filter((row) => row.status === "done");
}

export function hasFailedRow(items: readonly { id: string }[], rows: readonly ProgressRow[]): boolean {
  const ids = new Set(items.map((item) => item.id));
  return rows.some((row) => row.status === "error" && ids.has(row.id));
}

// True once the last photograph left to send is gone and at least one was added.
export function nothingLeftToSend(
  items: readonly { id: string }[],
  rows: readonly ProgressRow[],
  addedCount: number,
): boolean {
  return addedCount > 0 && pendingItems(items, rows).length === 0;
}

export function submitLabel(input: {
  busy: boolean;
  items: readonly { id: string }[];
  rows: readonly ProgressRow[];
}): string {
  if (input.busy) return copy.upload.busy;
  if (hasFailedRow(input.items, input.rows)) return copy.upload.retry(pendingItems(input.items, input.rows).length);
  return copy.upload.submit;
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
