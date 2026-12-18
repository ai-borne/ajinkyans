"use client";

import { useRef } from "react";
import { addedCount, uploadProgress } from "@/lib/upload-selection";
import { nothingLeftToSend, submitLabel } from "@/lib/upload-retry";
import { useUploadQueue } from "./use-upload-queue";
import { useUploadSubmit } from "./use-upload-submit";

// The upload form's view-model: the chosen photographs (use-upload-queue) and sending them (use-upload-submit).
export function useUpload(siteKey: string) {
  const busyRef = useRef(false);
  const queue = useUploadQueue({ busyRef });
  const submit = useUploadSubmit({ siteKey, queue, busyRef });
  const { items, rows } = queue;

  function onRemove(id: string) {
    const left = queue.remove(id);
    if (!left) return;
    submit.forget(id);
    if (nothingLeftToSend(left.items, left.rows, submit.savedCount())) submit.finish(left.items);
  }

  const progress = submit.busy || rows.length > 0 ? uploadProgress({ done: addedCount(rows), total: items.length }) : null;

  return {
    busy: submit.busy,
    picker: queue.picker,
    previews: queue.previews,
    progress,
    submitEnabled: submit.submitEnabled,
    submitLabel: submitLabel({ busy: submit.busy, items, rows }),
    turnstileSlots: submit.turnstileSlots,
    onFiles: queue.onFiles,
    onRemove,
    onSubmit: submit.onSubmit,
  };
}
