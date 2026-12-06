"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_UPLOAD_BYTES, OCCASIONS, PHOTO_HOUSES, readCaptureYear } from "@ajinkyans/core";
import { useSupabase } from "./providers";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

export function UploadForm({ siteKey }: { siteKey: string }) {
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
      toast.error("Choose a photograph");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Photographs must be 10 MB or smaller");
      return;
    }
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      if (prepared.size > MAX_UPLOAD_BYTES) {
        toast.error("Photographs must be 10 MB or smaller");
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
        toast.error(payload.error ?? "Upload failed");
        return;
      }
      toast.success("Photograph added");
      router.push(`/photo/${payload.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid max-w-xl gap-4" onSubmit={onSubmit}>
      <label className="grid gap-1 text-sm">
        Photograph
        <Input
          name="file"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          required
          onChange={(event) => void onFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <p className="text-sm text-ink-900/70">
        {captureYear ? `Capture year ${captureYear}` : "No capture date found. It will stay undated."}
      </p>
      <label className="grid gap-1 text-sm">
        Batch (pass-out year)
        <Input name="batchYear" inputMode="numeric" />
      </label>
      <label className="grid gap-1 text-sm">
        House
        <select name="house" className="h-10 rounded-md border border-maroon-800/20 bg-white px-3" defaultValue="">
          <option value="">None</option>
          {PHOTO_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Occasion
        <select name="occasion" className="h-10 rounded-md border border-maroon-800/20 bg-white px-3" defaultValue="">
          <option value="">None</option>
          {OCCASIONS.map((occasion) => (
            <option key={occasion.value} value={occasion.value}>
              {occasion.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Occasion note
        <Textarea name="occasionNote" maxLength={80} placeholder="Only used when the occasion is Other" />
      </label>
      <label className="grid gap-1 text-sm">
        Tag school numbers
        <Input name="schoolNumbers" placeholder="1204, 1188" />
      </label>
      <TurnstileField siteKey={siteKey} action="upload" onToken={onToken} />
      <Button disabled={busy || !token} type="submit">
        {busy ? "Uploading…" : "Add photograph"}
      </Button>
    </form>
  );
}

async function prepareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
  if (webp && webp.size > 0) return webp;
  const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  return jpeg && jpeg.size > 0 ? jpeg : file;
}
