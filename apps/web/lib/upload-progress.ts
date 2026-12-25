import { isRefusedRow } from "./upload-retry";
import { isAddedRow, type ProgressRow } from "./upload-selection";

export type PhotoState = "waiting" | "sending" | "saved" | "failed";

// One photograph's part of the overall count: how big it is, how much of it has left the phone, and where it stands.
export type PhotoTransfer = { id: string; size: number; sent: number; state: PhotoState };

export type OverallProgress = { percent: number; saved: number; failed: number; total: number };

function weight(size: number): number {
  return Number.isFinite(size) && size >= 1 ? size : 1;
}

// Only bytes that were really sent count, and never more than the photograph's own size.
function bytesDone(photo: PhotoTransfer): number {
  const size = weight(photo.size);
  if (photo.state === "saved") return size;
  if (photo.state !== "sending") return 0;
  return Number.isFinite(photo.sent) ? Math.min(Math.max(photo.sent, 0), size) : 0;
}

// One percentage for the whole batch. A saved photograph counts in full, a failed or waiting one counts for nothing,
// and one being sent counts for the bytes sent so far. A retry therefore carries on from the photographs already saved.
// It shows 100 only when the server has saved every photograph: bytes that have left the phone are not yet a saved photograph.
export function overallProgress(photos: readonly PhotoTransfer[]): OverallProgress {
  const saved = photos.filter((photo) => photo.state === "saved").length;
  const failed = photos.filter((photo) => photo.state === "failed").length;
  const total = photos.length;
  if (total === 0) return { percent: 0, saved, failed, total };
  if (saved === total) return { percent: 100, saved, failed, total };
  const whole = photos.reduce((sum, photo) => sum + weight(photo.size), 0);
  const done = photos.reduce((sum, photo) => sum + bytesDone(photo), 0);
  return { percent: Math.min(99, Math.floor((done / whole) * 100)), saved, failed, total };
}

function stateOf(row: ProgressRow | undefined): PhotoState {
  if (!row) return "waiting";
  if (isAddedRow(row)) return "saved";
  return row.status === "error" ? "failed" : "sending";
}

// Joins the chosen photographs, their rows and the bytes sent into the list the maths above reads.
// `sizes` holds the size actually sent, known once a photograph has been made ready; before that the chosen file's size is used.
// One that can never be added is not in the count.
export function photoTransfers(input: {
  items: readonly { id: string; file: { size: number } }[];
  rows: readonly ProgressRow[];
  sent: Readonly<Record<string, number>>;
  sizes: Readonly<Record<string, number>>;
}): PhotoTransfer[] {
  return input.items.flatMap((item) => {
    const row = input.rows.find(({ id }) => id === item.id);
    if (row && isRefusedRow(row)) return [];
    const state = stateOf(row);
    const size = input.sizes[item.id] ?? item.file.size;
    return [{ id: item.id, size, sent: state === "saved" ? size : (input.sent[item.id] ?? 0), state }];
  });
}
