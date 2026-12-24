"use client";

import { useMemo, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { applyProgressRow, canSubmit } from "@/lib/upload-selection";
import { uploadKeyFor } from "@/lib/upload-key";
import { createUploadPlan } from "@/lib/upload-plan";
import { captureDayOf } from "@/lib/capture-day";
import { resizePhoto } from "@/lib/photo-resizer";
import { noteSessionEnd } from "@/lib/member-fetch";
import { sendWithProgress } from "@/lib/send-with-progress";
import { uploadFormData, type UploadDetails } from "@/lib/upload-form-data";
import { acceptedUploadDecision, finishedUpload, readUploadReply, type FinishedUpload, type UploadResult } from "@/lib/upload-outcome";
import { keepFinishedRows, pendingItems, retryNotice, settleAttempt } from "@/lib/upload-retry";
import { prepareUpload, sentBytes, type PreparedUpload } from "./prepare-upload";
import { openBatchShare } from "./share-batch";
import { runUploadAttempt } from "./upload-attempt";
import { createTokenPool, tokenSlots } from "./upload-token";
import { useListsChanged } from "./use-lists-changed";
import type { UploadItem, UploadQueue } from "./use-upload-queue";
import type { UploadTransfer } from "./use-upload-transfer";

// What submit needs from the queue: the list, a way to record rows, and a way to empty the list.
type SubmitQueue = Pick<UploadQueue, "items" | "rows" | "setRows" | "release">;

// Sends the chosen photographs: resizing on the device, bot check, one upload per photograph, retry of the ones that failed, and the
// finished state shown to the member. `busyRef` is shared with the queue so photographs cannot be added during a send.
// `transfer` records the bytes sent for each photograph and which ones a member can no longer take out.
export function useUploadSubmit({
  siteKey,
  queue,
  busyRef,
  transfer,
}: {
  siteKey: string;
  queue: SubmitQueue;
  busyRef: MutableRefObject<boolean>;
  transfer: UploadTransfer;
}) {
  const supabase = useSupabase();
  const router = useRouter();
  const listsChanged = useListsChanged();
  const [busy, setBusy] = useState(false);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [finished, setFinished] = useState<FinishedUpload | null>(null);
  const [tokens] = useState(() => createTokenPool({ failed: copy.upload.failed }));
  const [slots] = useState(() => tokenSlots(tokens));
  // What the server already accepted, by photograph. It survives a failed attempt so a retry skips those photographs.
  const saved = useRef(new Map<string, UploadResult>());
  // One upload key per photograph, made on its first send and kept across retries so the server saves it only once.
  const keys = useRef(new Map<string, string>());
  // The post these photographs go in: one for the whole upload, kept across retries.
  const [plan] = useState(() => createUploadPlan(() => crypto.randomUUID()));
  // The pass-out year of the last submit. The share link names that batch.
  const sharedYear = useRef("");
  const { items, rows, setRows, release } = queue;

  const turnstileSlots = useMemo(
    () =>
      slots.map((slot) => ({
        ...slot,
        onReady: (widget: Parameters<typeof slot.onReady>[0]) => {
          slot.onReady(widget);
          setTurnstileReady(true);
        },
      })),
    [slots],
  );

  async function postFile(file: File, photo: PreparedUpload, id: string, details: UploadDetails, headers: Record<string, string> | undefined) {
    // From here the photograph can no longer be taken out of the list, and its bytes are counted as they go.
    transfer.begin(id, sentBytes(photo));
    const token = await tokens.nextToken();
    const uploadKey = uploadKeyFor(keys.current, id, () => crypto.randomUUID());
    const response = await sendWithProgress({
      url: "/api/v1/uploads",
      body: uploadFormData({ name: file.name, photo, details, uploadKey, post: plan.fieldsFor(id), token }),
      headers,
      onProgress: (loaded) => transfer.report(id, loaded),
    });
    noteSessionEnd(response.status);
    const payload = readUploadReply(response.payload);
    const decision = acceptedUploadDecision(payload);
    if (!response.ok || !decision) throw new Error(payload?.error || copy.upload.failed);
    return decision;
  }

  const pending = pendingItems(items, rows);
  const submitEnabled = canSubmit({
    fileCount: pending.length,
    turnstileReady,
    busy,
  });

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
    const data = new FormData(event.currentTarget);
    const shared: UploadDetails = {
      batchYear: String(data.get("batchYear") ?? ""),
      house: String(data.get("house") ?? ""),
      occasion: String(data.get("occasion") ?? ""),
      occasionNote: String(data.get("occasionNote") ?? ""),
      schoolNumbers: String(data.get("schoolNumbers") ?? ""),
    };
    const snapshot = items;
    sharedYear.current = shared.batchYear;
    plan.begin(shared, pending.map(({ id }) => id));
    busyRef.current = true;
    setBusy(true);
    setRows((current) => keepFinishedRows(current));
    // Start every photograph's bot check now, so they solve while the images are prepared.
    tokens.begin(pending.length);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const headers = sessionData.session
        ? { authorization: `Bearer ${sessionData.session.access_token}` }
        : undefined;
      const attempt = await runUploadAttempt({
        items: snapshot,
        rows,
        prepare: (file) => prepareUpload(file, { resize: resizePhoto, captureDay: captureDayOf }),
        upload: (file, photo, id) => postFile(file, photo, id, shared, headers),
        onRow: (row) => setRows((current) => applyProgressRow(current, row)),
        isRemoved: (id) => transfer.wasRemoved(id),
        onSaved: (id, accepted) => {
          saved.current.set(id, accepted);
          listsChanged();
        },
        onBusy: (value) => {
          // The queue clears its flag when its last photograph settles. Stay busy until this handler finishes.
          if (value) setBusy(true);
        },
      });
      const next = settleAttempt({ failed: attempt.failed, added: saved.current.size });
      if (next === "retry") toast.error(retryNotice({ failed: attempt.failed, added: saved.current.size }));
      else if (next === "finish") finish(snapshot);
    } catch {
      toast.error(copy.upload.failed);
    } finally {
      tokens.end();
      transfer.endAttempt();
      busyRef.current = false;
      setBusy(false);
    }
  }

  function finish(snapshot: readonly UploadItem[]) {
    // The page stays on the form and shows what happened, with a way to the photographs and the share button.
    setFinished(finishedUpload([...saved.current.values()], { rawBatchYear: sharedYear.current, origin: window.location.origin }));
    saved.current.clear();
    keys.current.clear();
    plan.clear();
    transfer.clear();
    release(snapshot);
    router.refresh();
  }

  return {
    busy,
    submitEnabled,
    turnstileSlots,
    finished,
    clearFinished: () => setFinished(null),
    // Opens WhatsApp with the batch link, after the member taps "Tell your batch".
    onShare: () => openBatchShare(finished?.shareLink, (url, target, features) => window.open(url, target, features)),
    onSubmit,
    finish,
    // A removed photograph's upload key is not kept.
    forget: (id: string) => keys.current.delete(id),
    // How many photographs the server has accepted across every attempt so far.
    savedCount: () => saved.current.size,
  };
}
