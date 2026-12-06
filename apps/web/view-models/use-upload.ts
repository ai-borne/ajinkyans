"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_UPLOAD_BYTES, readCaptureYear } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useSupabase } from "@/components/providers";
import { prepareImage } from "./prepare-image";

export function useUpload() {
  const supabase = useSupabase();
  const router = useRouter();
  const [token, setToken] = useState("");
  const [captureYear, setCaptureYear] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((value: string) => setToken(value), []);

  async function onFile(file: File | null) {
    if (!file) return;
    setCaptureYear(await readCaptureYear(file));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) {
      toast.error(copy.upload.choose);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(copy.upload.tooLarge);
      return;
    }
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      if (prepared.size > MAX_UPLOAD_BYTES) {
        toast.error(copy.upload.tooLarge);
        return;
      }
      const body = new FormData();
      body.set("file", prepared, "upload.webp");
      body.set("captureYear", captureYear ? String(captureYear) : "");
      body.set("batchYear", String(data.get("batchYear") ?? ""));
      body.set("house", String(data.get("house") ?? ""));
      body.set("occasion", String(data.get("occasion") ?? ""));
      body.set("occasionNote", String(data.get("occasionNote") ?? ""));
      body.set("schoolNumbers", String(data.get("schoolNumbers") ?? ""));
      body.set("turnstileToken", token);
      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch("/api/v1/uploads", {
        method: "POST",
        body,
        headers: sessionData.session ? { authorization: `Bearer ${sessionData.session.access_token}` } : undefined,
      });
      const payload = (await response.json()) as { error?: string; id?: string };
      if (!response.ok) {
        toast.error(payload.error ?? copy.upload.failed);
        return;
      }
      toast.success(copy.upload.added);
      router.push(`/photo/${payload.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return { token, captureYear, busy, onToken, onFile, onSubmit };
}
