"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { splitPhotos } from "@/lib/upload-accept";
import { overallProgress, photoTransfers } from "@/lib/upload-progress";
import { nothingLeftToSend, submitLabel } from "@/lib/upload-retry";
import { uploadProgress } from "@/lib/upload-selection";
import { useUploadQueue } from "./use-upload-queue";
import { useUploadSubmit } from "./use-upload-submit";
import { useUploadTransfer } from "./use-upload-transfer";

// The upload form's view-model: the chosen photographs (use-upload-queue), the bytes sent for each (use-upload-transfer)
// and sending them (use-upload-submit).
export function useUpload(siteKey: string) {
  const busyRef = useRef(false);
  const transfer = useUploadTransfer();
  // A photograph can be taken out during a send until its own send begins. Then the send skips it.
  const queue = useUploadQueue({
    busyRef,
    removableWhileBusy: (id) => !transfer.isLocked(id),
    onRemoved: transfer.markRemoved,
  });
  const submit = useUploadSubmit({ siteKey, queue, busyRef, transfer });
  const { items, rows } = queue;

  // Chosen and dropped photographs take the same way in: only photographs are kept, as many as
  // one post holds, and the member is told about the rest.
  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const { photos, skipped } = splitPhotos(Array.from(list));
    if (skipped > 0) toast.error(copy.upload.skipped(skipped));
    const taken = photos.slice(0, Math.max(0, MAX_PHOTOS_PER_POST - items.length));
    if (taken.length < photos.length) toast.error(copy.upload.tooMany(MAX_PHOTOS_PER_POST));
    if (taken.length === 0) return;
    submit.clearFinished();
    queue.onFiles(taken);
  }

  function onRemove(id: string) {
    const left = queue.remove(id);
    if (!left) return;
    submit.forget(id);
    transfer.forget(id);
    // While a send is running it finishes by itself; only a retry's last photograph is finished from here.
    if (!busyRef.current && nothingLeftToSend(left.items, left.rows, submit.savedCount())) submit.finish(left.items);
  }

  const totals = overallProgress(photoTransfers({ items, rows, sent: transfer.state.sent, sizes: transfer.state.sizes }));
  const progress =
    submit.busy || rows.length > 0
      ? {
          percent: totals.percent,
          text: uploadProgress({ done: totals.saved, total: totals.total }),
          valueText: copy.upload.progressValue(totals.percent, totals.saved, totals.total),
          failedText: totals.failed > 0 ? copy.upload.notAdded(totals.failed) : null,
        }
      : null;

  const previews = queue.previews.map((item) => ({
    ...item,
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
    submitLabel: submitLabel({ busy: submit.busy, items, rows }),
    turnstileSlots: submit.turnstileSlots,
    onFiles,
    onRemove,
    onShare: submit.onShare,
    onSubmit: submit.onSubmit,
  };
}
