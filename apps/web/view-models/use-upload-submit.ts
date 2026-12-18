"use client";

import { useMemo, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { applyProgressRow, canSubmit } from "@/lib/upload-selection";
import { uploadKeyFor } from "@/lib/upload-key";
import { acceptedUploadDecision, uploadOutcome, type UploadResult } from "@/lib/upload-outcome";
import { keepFinishedRows, pendingItems, retryNotice, settleAttempt } from "@/lib/upload-retry";
import { shrinkImage } from "./image-codec";
import { prepareUpload } from "./prepare-upload";
import { offerBatchShare } from "./share-batch";
import { runUploadAttempt } from "./upload-attempt";
import { createTokenPool, tokenSlots } from "./upload-token";
import type { UploadItem, UploadQueue } from "./use-upload-queue";

type SharedFields = {
  batchYear: string;
  house: string;
  occasion: string;
  occasionNote: string;
  schoolNumbers: string;
};

// What submit needs from the queue: the list, a way to record rows, and a way to empty the list.
type SubmitQueue = Pick<UploadQueue, "items" | "rows" | "setRows" | "release">;

// Sends the chosen photographs: bot check, one upload per photograph, retry of the ones that failed, and the
// outcome shown to the member. `busyRef` is shared with the queue so the list is locked during a send.
export function useUploadSubmit({
  siteKey,
  queue,
  busyRef,
}: {
  siteKey: string;
  queue: SubmitQueue;
  busyRef: MutableRefObject<boolean>;
}) {
  const supabase = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [tokens] = useState(() => createTokenPool({ failed: copy.upload.failed }));
  const [slots] = useState(() => tokenSlots(tokens));
  // What the server already accepted, by photograph. It survives a failed attempt so a retry skips those photographs.
  const saved = useRef(new Map<string, UploadResult>());
  // One upload key per photograph, made on its first send and kept across retries so the server saves it only once.
  const keys = useRef(new Map<string, string>());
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

  async function postFile(file: File, body: Blob, id: string, shared: SharedFields, headers: HeadersInit | undefined) {
    const token = await tokens.nextToken();
    const form = new FormData();
    form.set("file", body, file.name);
    form.set("batchYear", shared.batchYear);
    form.set("house", shared.house);
    form.set("occasion", shared.occasion);
    form.set("occasionNote", shared.occasionNote);
    form.set("schoolNumbers", shared.schoolNumbers);
    form.set("uploadKey", uploadKeyFor(keys.current, id, () => crypto.randomUUID()));
    form.set("turnstileToken", token);
    const response = await fetch("/api/v1/uploads", { method: "POST", body: form, headers });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      id?: string;
      moderation?: string;
    } | null;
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
    const shared: SharedFields = {
      batchYear: String(data.get("batchYear") ?? ""),
      house: String(data.get("house") ?? ""),
      occasion: String(data.get("occasion") ?? ""),
      occasionNote: String(data.get("occasionNote") ?? ""),
      schoolNumbers: String(data.get("schoolNumbers") ?? ""),
    };
    const snapshot = items;
    sharedYear.current = shared.batchYear;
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
        prepare: (file) => prepareUpload(file, shrinkImage),
        upload: (file, body, id) => postFile(file, body, id, shared, headers),
        onRow: (row) => setRows((current) => applyProgressRow(current, row)),
        onSaved: (id, accepted) => saved.current.set(id, accepted),
        onBusy: (value) => {
          // The queue clears its flag before the redirect. Stay busy until this handler finishes.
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
      busyRef.current = false;
      setBusy(false);
    }
  }

  function finish(snapshot: readonly UploadItem[]) {
    const outcome = uploadOutcome([...saved.current.values()]);
    for (const sentence of outcome.sentences) toast.success(sentence);
    offerBatchShare(
      { count: outcome.shareCount, rawBatchYear: sharedYear.current, origin: window.location.origin },
      { notify: (message, options) => toast(message, options), open: (url, target, features) => window.open(url, target, features) },
    );
    saved.current.clear();
    keys.current.clear();
    release(snapshot);
    if (outcome.path) router.push(outcome.path);
    router.refresh();
  }

  return {
    busy,
    submitEnabled,
    turnstileSlots,
    onSubmit,
    finish,
    // A removed photograph's upload key is not kept.
    forget: (id: string) => keys.current.delete(id),
    // How many photographs the server has accepted across every attempt so far.
    savedCount: () => saved.current.size,
  };
}
