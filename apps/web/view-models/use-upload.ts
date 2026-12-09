"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { useSupabase } from "@/components/providers";
import { copy } from "@/content/copy";
import { uploadSavedCopy } from "@/lib/upload-saved";
import { prepareImage } from "./prepare-image";
import { prepareUploadFile, runUploadQueue, type UploadRow } from "./upload-queue";
import { createTokenQueue, type TurnstileWidget } from "./upload-token";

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
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [picker, setPicker] = useState(0);
  const tokens = useRef(createTokenQueue(copy.upload.failed));

  const onToken = useCallback((value: string) => tokens.current.onToken(value), []);
  const onReady = useCallback((widget: TurnstileWidget) => tokens.current.onReady(widget), []);

  function onFiles(list: FileList | File[]) {
    setFiles(Array.from(list));
    setRows([]);
  }

  function remember(row: UploadRow) {
    setRows((current) => {
      const index = current.findIndex((item) => item.id === row.id);
      if (index === -1) return [...current, row];
      const next = current.slice();
      next[index] = row;
      return next;
    });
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
    const payload = (await response.json().catch(() => null)) as { error?: string; id?: string } | null;
    if (!response.ok || !payload?.id) throw new Error(payload?.error || copy.upload.failed);
    return payload.id;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!siteKey) {
      toast.error(copy.turnstile.missing);
      return;
    }
    if (files.length === 0) {
      toast.error(copy.upload.choose);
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
    setBusy(true);
    const saved: string[] = [];
    let failed = 0;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const headers = sessionData.session
        ? { authorization: `Bearer ${sessionData.session.access_token}` }
        : undefined;
      await runUploadQueue({
        files,
        prepare,
        upload: async (file, body) => {
          saved.push(await postFile(file, body, shared, headers));
        },
        onRow: (row) => {
          remember(row);
          if (row.status === "error") failed += 1;
        },
        onBusy: setBusy,
      });
      if (failed === 0 && saved.length === 1 && saved[0]) {
        toast.success(uploadSavedCopy(1));
        setFiles([]);
        setPicker((value) => value + 1);
        router.push(`/photo/${saved[0]}`);
        router.refresh();
      } else if (failed === 0 && saved.length > 1) {
        toast.success(uploadSavedCopy(saved.length));
        setFiles([]);
        setPicker((value) => value + 1);
        router.refresh();
      }
    } catch {
      toast.error(copy.upload.failed);
    } finally {
      setBusy(false);
    }
  }

  return { busy, files, rows, picker, onToken, onReady, onFiles, onSubmit };
}
