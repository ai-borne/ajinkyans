"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { fetchDateReader } from "@/lib/capture-day";
import { statusLine } from "@/lib/status-line";
import { splitPhotos } from "@/lib/upload-accept";
import { overallProgress, photoTransfers } from "@/lib/upload-progress";
import { isRefusedRow, nothingLeftToSend, pendingItems, retryable, sendingNote, submitLabel } from "@/lib/upload-retry";
import { uploadProgress } from "@/lib/upload-selection";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { useOffline } from "./use-offline";
import { useUploadQueue } from "./use-upload-queue";
import { useUploadSubmit, type UploadHost } from "./use-upload-submit";
import { useUploadTransfer } from "./use-upload-transfer";

// The upload's view-model: the chosen photographs (use-upload-queue), the bytes sent for each (use-upload-transfer) and sending them
// (use-upload-submit). It lives in the member layout (use-upload-host), so a send goes on while the member looks at other tabs.
export function useUpload(siteKey: string, host: UploadHost = {}) {
  const busyRef = useRef(false);
  const transfer = useUploadTransfer();
  // A photograph can be taken out during a send until its own send begins. Then the send skips it.
  const queue = useUploadQueue({
    busyRef,
    removableWhileBusy: (id) => !transfer.isLocked(id),
    onRemoved: transfer.markRemoved,
  });
  const submit = useUploadSubmit({ siteKey, queue, busyRef, transfer, host });
  const { items, rows } = queue;
  const offline = useOffline();
  const working = rows.filter((row) => !isRefusedRow(row));
  const pending = pendingItems(items, rows);
  const unsent = submit.busy ? pending.length : 0;
  const waiting = submit.resuming || transfer.state.waiting.length > 0;
  const total = submit.busy ? working.length + items.length - rows.length : 0;
  const stopped = submit.busy ? 0 : retryable(rows).length;
  const refused = submit.busy ? 0 : rows.filter(isRefusedRow).length;
  const kept = submit.busy && pending.every(({ id }) => submit.kept.includes(id));
  // Cloudflare's script comes with the first photograph there is to send, and then stays.
  const [botCheck, setBotCheck] = useState(false);
  if (pending.length > 0 && !botCheck) setBotCheck(true);

  // The band under the header says it too.
  useEffect(() => uploadStatus.tell({ unsent, waiting, total, stopped, refused, kept }), [unsent, waiting, total, stopped, refused, kept]);
  useEffect(() => () => uploadStatus.tell(NOTHING_SENDING), []);

  // Chosen and dropped photographs take the same way in: only photographs are kept, as many as
  // one post holds, and the member is told about the rest.
  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const { photos, skipped } = splitPhotos(Array.from(list));
    if (skipped > 0) toast.error(copy.upload.skipped(skipped));
    const taken = photos.slice(0, Math.max(0, MAX_PHOTOS_PER_POST - (items.length - rows.filter(isRefusedRow).length)));
    if (taken.length < photos.length) toast.error(copy.upload.tooMany(MAX_PHOTOS_PER_POST));
    if (taken.length === 0) return;
    submit.clearFinished();
    queue.onFiles(taken);
    fetchDateReader();
  }

  function onRemove(id: string) {
    const left = queue.remove(id);
    if (!left) return;
    submit.forget(id);
    transfer.forget(id);
    if (submit.resuming && pendingItems(left.items, left.rows).length === 0) submit.nothingToResume();
    // While a send is running it finishes by itself; only a retry's last photograph is finished from here.
    if (!busyRef.current && nothingLeftToSend(left.items, left.rows, submit.savedCount())) submit.finish(left.items);
  }

  // The sheet was closed. What waits for the member stays, and so does a send that is going on.
  function onClosed() {
    if (busyRef.current) return;
    const stays = new Set(retryable(rows).map(({ id }) => id));
    const gone = items.filter(({ id }) => !stays.has(id));
    for (const { id } of gone) submit.forget(id);
    if (gone.length > 0) queue.release(gone);
    submit.clearFinished();
  }

  const totals = overallProgress(photoTransfers({ items, rows, sent: transfer.state.sent, sizes: transfer.state.sizes }));
  const progress =
    submit.busy || working.length > 0
      ? {
          percent: totals.percent,
          text: uploadProgress({ done: totals.saved, total: totals.total }),
          valueText: copy.upload.progressValue(totals.percent, totals.saved, totals.total),
          note: submit.busy ? statusLine({ offline, unsent, waiting }) : null,
          hint: submit.busy ? (kept ? copy.upload.mayLeave : copy.upload.stayOpen) : null,
          failedText: totals.failed > 0 ? copy.upload.notAdded(totals.failed) : null,
        }
      : null;

  const previews = queue.previews.map((item) => ({
    ...item,
    // Only for one that is on its way.
    note:
      item.status === "uploading"
        ? sendingNote({
            offline,
            waiting: transfer.state.waiting.includes(item.id),
            sent: transfer.state.sent[item.id] ?? 0,
            size: transfer.state.sizes[item.id],
          })
        : null,
    canRemove: !submit.busy || !transfer.state.locked.includes(item.id),
  }));

  const done = submit.finished;
  const finished = done
    ? {
        sentences: done.sentences,
        path: done.path,
        linkLabel: done.path ? (done.path.startsWith("/photo/") ? copy.upload.viewPhoto : copy.upload.viewArchive) : null,
        canShare: done.shareLink !== null,
      }
    : null;

  return {
    busy: submit.busy,
    picker: queue.picker,
    previews,
    progress,
    finished,
    submitEnabled: submit.submitEnabled,
    submitLabel: submitLabel({ busy: submit.busy, offline, items, rows }),
    // Where to go when the session ended during a send.
    signInHref: rows.some((row) => row.failure === "signIn") ? "/login" : null,
    botCheck,
    checkMissing: siteKey === "",
    turnstileSlots: submit.turnstileSlots,
    words: submit.words,
    onFiles,
    onRemove,
    onShare: submit.onShare,
    onSubmit: submit.onSubmit,
    onClosed,
    stop: submit.stop,
  };
}
