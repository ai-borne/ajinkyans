"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { applyProgressRow, canSubmit } from "@/lib/upload-selection";
import { createUploadJobs } from "@/lib/upload-jobs";
import { captureDayOf } from "@/lib/capture-day";
import { deviceConnection } from "@/lib/connection";
import { deviceDiagnostics } from "@/lib/diagnostics";
import { resizePhoto } from "@/lib/photo-resizer";
import { deviceTimers } from "@/lib/timers";
import { uploadDetailsFrom, type UploadDetails } from "@/lib/upload-form-data";
import { finishedUpload, type FinishedUpload, type UploadResult } from "@/lib/upload-outcome";
import { uploadReport } from "@/lib/upload-failure";
import { createRecovery, type Recovery } from "@/lib/upload-recovery";
import { isRefusedRow, keepFinishedRows, pendingItems, retryNotice, settleAttempt } from "@/lib/upload-retry";
import { uploadStore } from "@/lib/upload-store";
import { prepareUpload, sentBytes } from "./prepare-upload";
import { sendPhoto } from "./send-photo";
import { openBatchShare } from "./share-batch";
import { runUploadAttempt } from "./upload-attempt";
import { createUploadCopies } from "./upload-copies";
import { UPLOAD_CONCURRENCY } from "./upload-queue";
import { useBotChecks } from "./use-bot-checks";
import { useListsChanged } from "./use-lists-changed";
import { useTagsNotice } from "./use-tags-notice";
import { useUnsentPhotos } from "./use-unsent-photos";
import type { UploadItem, UploadQueue } from "./use-upload-queue";
import type { UploadTransfer } from "./use-upload-transfer";

/** What the sending asks of whoever shows it. */
export type UploadHost = {
  /** Whose photographs these are. Until that is known nothing is kept on the device, and nothing kept there is sent. */
  memberId?: string | null;
  /** Whether the member has the upload in front of them, with its Retry button. */
  watched?: () => boolean;
  onFinished?: (finished: FinishedUpload) => void;
  /** Some were added, whatever became of the rest. */
  onAdded?: () => void;
};

// What submit needs from the queue: the list, a way to record rows, and ways to fill and empty the list.
type SubmitQueue = Pick<UploadQueue, "items" | "rows" | "setRows" | "release" | "restore">;

// Sends the chosen photographs: resizing on the device, keeping the copies there until they are sent (upload-copies.ts), bot check, one
// upload per photograph, getting them through a bad line (lib/upload-recovery.ts), retry of the ones that failed, and the finished state
// shown to the member. What an earlier visit left on the device goes on by itself. `busyRef` is shared with the queue so photographs
// cannot be added during a send. `transfer` records the bytes sent for each photograph and which ones a member can no longer take out.
export function useUploadSubmit({
  siteKey,
  queue,
  busyRef,
  transfer,
  host: { memberId = null, watched = () => true, onFinished, onAdded },
}: {
  siteKey: string;
  queue: SubmitQueue;
  busyRef: MutableRefObject<boolean>;
  transfer: UploadTransfer;
  host: UploadHost;
}) {
  const supabase = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const tellTagsNotSaved = useTagsNotice();
  const { tokens, slots: turnstileSlots, ready: turnstileReady } = useBotChecks();
  const [sending, setSending] = useState(false);
  // Photographs of an earlier visit are here, and go on as soon as the bot check is.
  const [resuming, setResuming] = useState(false);
  const [finished, setFinished] = useState<FinishedUpload | null>(null);
  // The photographs that closing the app would not lose.
  const [kept, setKept] = useState<readonly string[]>([]);
  // What the server already accepted, by photograph. It survives a failed attempt so a retry skips those photographs.
  const saved = useRef(new Map<string, UploadResult>());
  // The photographs in the list that can never be added as they are.
  const refused = useRef(new Set<string>());
  // What gets the send in progress through a bad line, and what cuts off the photographs on their way.
  const going = useRef<{ recovery: Recovery; cut: AbortController } | null>(null);
  // The member has ended it, so there is nothing to tell them.
  const ended = useRef(false);
  const member = useUnsentPhotos({
    memberId,
    onFound(photos) {
      for (const photo of photos) {
        jobs.restore(photo);
        copies.restore(photo);
      }
      restore(photos);
      setKept((current) => [...current, ...photos.map(({ id }) => id)]);
      busyRef.current = true;
      ended.current = false;
      setResuming(true);
    },
    onOtherMember() {
      stop();
      release(items);
      clearAll();
    },
  });
  // The key, words and post of each photograph, kept across retries.
  const [jobs] = useState(() => createUploadJobs(() => crypto.randomUUID()));
  const [copies] = useState(() =>
    createUploadCopies({
      store: uploadStore,
      describe: ({ id, file }) => {
        const { uploadKey, details, post } = jobs.of(id);
        return { id: uploadKey, memberId: member.current ?? "", name: file.name, details, post };
      },
      isRemoved: transfer.wasRemoved,
      onKept: (id) => setKept((current) => (current.includes(id) ? current : [...current, id])),
    }),
  );
  const { items, rows, setRows, release, restore } = queue;
  const busy = sending || resuming;

  const stop = useCallback(() => {
    ended.current = true;
    going.current?.recovery.stop();
    going.current?.cut.abort();
  }, []);

  useEffect(() => {
    ended.current = false;
    return () => {
      ended.current = true;
      going.current?.recovery.stop();
    };
  }, []);

  const pending = pendingItems(items, rows);
  const submitEnabled = canSubmit({ fileCount: pending.length, turnstileReady, busy });

  // One press of the button, or, with no details, the rest of what an earlier visit began.
  async function send(details: UploadDetails | null) {
    const snapshot = details ? items : items.filter(({ id }) => jobs.knows(id));
    const toSend = pendingItems(snapshot, rows);
    const diagnostics = deviceDiagnostics();
    diagnostics.crumb("uploadStarted");
    const recovery = createRecovery({
      connection: deviceConnection(),
      timers: deviceTimers(),
      atOnce: UPLOAD_CONCURRENCY,
      onWaiting: (id) => {
        diagnostics.crumb("uploadWaiting");
        transfer.wait(id);
      },
      onGaveUp: (why) => diagnostics.report(uploadReport(why)),
    });
    const cut = new AbortController();
    const addedBefore = saved.current.size;
    going.current = { recovery, cut };
    // The member may have ended the rest of an earlier visit's before the bot check let it begin. Then it stops here, and is kept.
    if (details) ended.current = false;
    else if (ended.current) recovery.stop();
    jobs.begin(details, toSend.map(({ id }) => id));
    busyRef.current = true;
    setSending(true);
    setResuming(false);
    setRows((current) => keepFinishedRows(current));
    // Start every photograph's bot check now, so they solve while the images are prepared.
    tokens.begin(toSend.length);
    copies.start(toSend, async (file) => {
      // After a stop, or with the session gone, there is nobody to make it ready for. After a limit it is kept for later.
      const why = recovery.over();
      if (why && why.kind !== "wait") throw why;
      return prepareUpload(file, { resize: resizePhoto, captureDay: (chosen) => captureDayOf(chosen, { ready: recovery.ready }) });
    });
    try {
      const attempt = await runUploadAttempt({
        items: snapshot,
        rows,
        prepare: (file, id) => copies.take({ id, file }),
        upload: (file, photo, id) => recovery.send(id, () => {
            // From here the photograph can no longer be taken out of the list, and its bytes are counted as they go.
            transfer.begin(id, sentBytes(photo));
            const onProgress = (loaded: number) => transfer.report(id, loaded);
            return sendPhoto({ client: supabase, memberId: member.current, tokens, name: file.name, photo, job: jobs.of(id), onProgress, signal: cut.signal });
          }),
        onRow: (row) => {
          if (isRefusedRow(row)) {
            refused.current.add(row.id);
            copies.forget(row.id);
          }
          setRows((current) => applyProgressRow(current, row));
        },
        isRemoved: (id) => transfer.wasRemoved(id),
        onSaved: (id, accepted) => {
          saved.current.set(id, accepted);
          copies.forget(id);
          listsChanged();
          // At once: the rest may not go, or the app may be closed, before there is an end to say it at.
          if (accepted.tagsNotSaved) tellTagsNotSaved(jobs.of(id).post.postKey);
        },
        onBusy: (value) => {
          // The queue clears its flag when its last photograph settles. Stay busy until this handler finishes.
          if (value) setSending(true);
        },
      });
      // Whoever hears that they are added may close the app at once.
      await copies.forgotten();
      const next = settleAttempt({ failed: attempt.failed, added: saved.current.size });
      const notAdded = attempt.failed + attempt.refused;
      if (saved.current.size > addedBefore) onAdded?.();
      if (next === "finish") finish(snapshot);
      else if (ended.current) return;
      // With the sheet closed there is no Retry to speak of, and nor is there for a photograph that can never be added.
      else if (next === "retry" && watched()) toast.error(retryNotice({ failed: attempt.failed, added: saved.current.size }));
      else if (notAdded > 0) toast.error(copy.upload.notAdded(notAdded));
    } catch (error) {
      diagnostics.report({ area: "upload", error });
      toast.error(copy.upload.failed);
    } finally {
      tokens.end();
      recovery.stop();
      transfer.endAttempt();
      going.current = null;
      busyRef.current = false;
      setSending(false);
    }
  }

  const resume = useEffectEvent(() => void send(null));
  useEffect(() => {
    if (resuming && turnstileReady) return deviceTimers().after(0, resume);
  }, [resuming, turnstileReady]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!siteKey) {
      toast.error(copy.turnstile.missing);
      return;
    }
    if (!submitEnabled) {
      if (items.length === 0) toast.error(copy.upload.choose);
      return;
    }
    await send(uploadDetailsFrom(new FormData(event.currentTarget)));
  }

  function clearAll() {
    saved.current.clear();
    jobs.clear();
    transfer.clear();
    setKept([]);
  }

  function finish(snapshot: readonly UploadItem[]) {
    // The sheet stays on the form and shows what happened, with a way to the photographs and the share button.
    const added = snapshot.filter(({ id }) => saved.current.has(id));
    const share = { rawBatchYear: jobs.batchYear(added.map(({ id }) => id)), origin: window.location.origin };
    const done = finishedUpload([...saved.current.values()], share, refused.current.size);
    setFinished(done);
    onFinished?.(done);
    clearAll();
    release(added);
    router.refresh();
  }

  return {
    busy,
    resuming,
    submitEnabled,
    turnstileSlots,
    finished,
    clearFinished: () => setFinished(null),
    // Opens WhatsApp with the batch link, after the member taps "Tell your batch".
    onShare: () => openBatchShare(finished?.shareLink),
    onSubmit,
    finish,
    stop,
    // Nothing is kept of a removed photograph.
    forget: (id: string) => {
      copies.forget(id);
      jobs.forget(id);
      refused.current.delete(id);
    },
    // The last photograph of an earlier visit was taken out before it went on.
    nothingToResume: () => {
      busyRef.current = false;
      setResuming(false);
    },
    // How many photographs the server has accepted across every attempt so far.
    savedCount: () => saved.current.size,
    kept,
    /** What the form says when it is opened again during an upload. */
    words: jobs.words(),
  };
}
