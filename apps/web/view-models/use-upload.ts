"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import {
  addSelection,
  addedCount,
  applyProgressRow,
  attachRowStatus,
  canSubmit,
  nextStamp,
  removeSelection,
  uploadProgress,
} from "@/lib/upload-selection";
import { uploadKeyFor } from "@/lib/upload-key";
import { acceptedUploadDecision, uploadOutcome, type UploadResult } from "@/lib/upload-outcome";
import {
  keepFinishedRows,
  nothingLeftToSend,
  pendingItems,
  retryNotice,
  settleAttempt,
  submitLabel,
} from "@/lib/upload-retry";
import { shrinkImage } from "./image-codec";
import { prepareUpload } from "./prepare-upload";
import { runUploadAttempt } from "./upload-attempt";
import type { UploadRow } from "./upload-queue";
import { offerBatchShare } from "./share-batch";
import { createTokenPool, tokenSlots } from "./upload-token";

type Item = { id: string; file: File; previewUrl: string };

type SharedFields = {
  batchYear: string;
  house: string;
  occasion: string;
  occasionNote: string;
  schoolNumbers: string;
};

export function useUpload(siteKey: string) {
  const supabase = useSupabase();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [picker, setPicker] = useState(0);
  const [tokens] = useState(() => createTokenPool({ failed: copy.upload.failed }));
  const [slots] = useState(() => tokenSlots(tokens));
  const busyRef = useRef(false);
  // What the server already accepted, by photograph. It survives a failed attempt so a retry skips those photographs.
  const saved = useRef(new Map<string, UploadResult>());
  // One upload key per photograph, made on its first send and kept across retries so the server saves it only once.
  const keys = useRef(new Map<string, string>());
  const itemsRef = useRef<Item[]>([]);
  // The next photograph number. It only grows, so a removed photograph's id is never given to a new one.
  const stampFloor = useRef(0);
  // The pass-out year of the last submit. The share link names that batch.
  const sharedYear = useRef("");

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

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

  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    const created = incoming.map((file) => URL.createObjectURL(file));
    const floor = stampFloor.current;
    const chosen = addSelection(itemsRef.current, incoming, floor);
    stampFloor.current = nextStamp(chosen, floor);
    const kept = new Set(chosen.map((item) => item.id));
    setItems((current) => {
      const selected = addSelection(current, incoming, floor);
      const known = new Map(current.map((item) => [item.id, item.previewUrl]));
      let fresh = 0;
      return selected.map((item) => {
        const existing = known.get(item.id);
        if (existing) return { id: item.id, file: item.file, previewUrl: existing };
        const previewUrl = created[fresh] ?? URL.createObjectURL(item.file);
        fresh += 1;
        return { id: item.id, file: item.file, previewUrl };
      });
    });
    setRows((current) => current.filter((row) => kept.has(row.id)));
  }

  function onRemove(id: string) {
    if (busyRef.current) return;
    const removed = itemsRef.current.find((item) => item.id === id);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    const remaining = removeSelection(itemsRef.current, id);
    const remainingRows = removeSelection(rows, id);
    keys.current.delete(id);
    setItems(remaining);
    setRows(remainingRows);
    if (nothingLeftToSend(remaining, remainingRows, saved.current.size)) finish(remaining);
  }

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

  function finish(snapshot: Item[]) {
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

  function release(snapshot: Item[]) {
    for (const item of snapshot) URL.revokeObjectURL(item.previewUrl);
    setItems([]);
    setRows([]);
    setPicker((value) => value + 1);
  }

  const progress = busy || rows.length > 0 ? uploadProgress({ done: addedCount(rows), total: items.length }) : null;
  const previews = attachRowStatus(items, rows).map((item) => ({
    id: item.id,
    name: item.file.name,
    previewUrl: item.previewUrl,
    status: item.status,
    error: item.error,
  }));

  return {
    busy,
    picker,
    previews,
    progress,
    submitEnabled,
    submitLabel: submitLabel({ busy, items, rows }),
    turnstileSlots,
    onFiles,
    onRemove,
    onSubmit,
  };
}
