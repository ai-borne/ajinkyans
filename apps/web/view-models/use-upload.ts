"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import {
  addSelection,
  applyProgressRow,
  attachRowStatus,
  canSubmit,
  finishedCount,
  progressIndex,
  removeSelection,
  uploadProgress,
} from "@/lib/upload-selection";
import { acceptedUploadDecision, uploadOutcome, type UploadResult } from "@/lib/upload-outcome";
import { prepareImage } from "./prepare-image";
import { prepareUploadFile, runUploadQueue, type UploadRow } from "./upload-queue";
import { createTokenQueue, type TurnstileWidget } from "./upload-token";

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
  const tokens = useRef(createTokenQueue(copy.upload.failed));
  const busyRef = useRef(false);
  const itemsRef = useRef<Item[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

  const onToken = useCallback((value: string) => tokens.current.onToken(value), []);
  const onReady = useCallback((widget: TurnstileWidget) => {
    tokens.current.onReady(widget);
    setTurnstileReady(true);
  }, []);

  function onFiles(list: FileList | File[]) {
    if (busyRef.current) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    const created = incoming.map((file) => URL.createObjectURL(file));
    const kept = new Set(addSelection(itemsRef.current, incoming).map((item) => item.id));
    setItems((current) => {
      const selected = addSelection(current, incoming);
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
    setItems((current) => removeSelection(current, id));
    setRows((current) => removeSelection(current, id));
  }

  async function prepare(file: File) {
    if (file.size === 0) throw new Error(copy.upload.choose);
    if (file.size > MAX_UPLOAD_BYTES) throw new Error(copy.upload.tooLarge);
    const prepared = await prepareUploadFile(file, async (heic) => {
      try {
        return await prepareImage(heic);
      } catch {
        throw new Error(copy.upload.heic);
      }
    });
    if (prepared.size > MAX_UPLOAD_BYTES) throw new Error(copy.upload.tooLarge);
    return prepared;
  }

  async function postFile(file: File, body: Blob, shared: SharedFields, headers: HeadersInit | undefined) {
    const token = await tokens.current.nextToken();
    const form = new FormData();
    form.set("file", body, file.name);
    form.set("batchYear", shared.batchYear);
    form.set("house", shared.house);
    form.set("occasion", shared.occasion);
    form.set("occasionNote", shared.occasionNote);
    form.set("schoolNumbers", shared.schoolNumbers);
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

  const submitEnabled = canSubmit({
    fileCount: items.length,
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
    busyRef.current = true;
    setBusy(true);
    setRows([]);
    const saved: UploadResult[] = [];
    let failed = 0;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const headers = sessionData.session
        ? { authorization: `Bearer ${sessionData.session.access_token}` }
        : undefined;
      await runUploadQueue({
        files: snapshot.map((item) => item.file),
        prepare,
        upload: async (file, body) => {
          saved.push(await postFile(file, body, shared, headers));
        },
        onRow: (row) => {
          const source = snapshot[progressIndex(row.id)];
          const recorded: UploadRow = source ? { ...row, id: source.id } : row;
          setRows((current) => applyProgressRow(current, recorded));
          if (recorded.status === "error") failed += 1;
        },
        onBusy: (value) => {
          // The queue clears its flag before the redirect. Stay busy until this handler finishes.
          if (value) setBusy(true);
        },
      });
      if (failed === 0 && saved.length > 0) {
        const outcome = uploadOutcome(saved);
        for (const sentence of outcome.sentences) toast.success(sentence);
        release(snapshot);
        if (outcome.path) router.push(outcome.path);
        router.refresh();
      }
    } catch {
      toast.error(copy.upload.failed);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function release(snapshot: Item[]) {
    for (const item of snapshot) URL.revokeObjectURL(item.previewUrl);
    setItems([]);
    setRows([]);
    setPicker((value) => value + 1);
  }

  const done = finishedCount(rows);
  const progress = busy || rows.length > 0 ? uploadProgress({ done, total: items.length }) : null;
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
    onToken,
    onReady,
    onFiles,
    onRemove,
    onSubmit,
  };
}
