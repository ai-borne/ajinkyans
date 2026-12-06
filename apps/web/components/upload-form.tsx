"use client";

import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useUpload } from "@/view-models/use-upload";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const selectClass = "h-10 rounded-md border border-maroon-800/20 bg-white px-3";

export function UploadForm({ siteKey }: { siteKey: string }) {
  const upload = useUpload();
  return (
    <form className="grid max-w-xl gap-4" onSubmit={upload.onSubmit}>
      <label className="grid gap-1 text-sm">
        {copy.upload.file}
        <Input
          name="file"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          required
          onChange={(event) => void upload.onFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <p className="text-sm text-ink-900/70">
        {upload.captureYear ? copy.upload.capture(upload.captureYear) : copy.upload.noCapture}
      </p>
      <label className="grid gap-1 text-sm">
        {copy.upload.batch}
        <Input name="batchYear" inputMode="numeric" />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.upload.house}
        <select name="house" className={selectClass} defaultValue="">
          <option value="">{copy.none}</option>
          {PHOTO_HOUSES.map((house) => (
            <option key={house.value} value={house.value}>
              {house.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        {copy.upload.occasion}
        <select name="occasion" className={selectClass} defaultValue="">
          <option value="">{copy.none}</option>
          {OCCASIONS.map((occasion) => (
            <option key={occasion.value} value={occasion.value}>
              {occasion.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        {copy.upload.note}
        <Textarea name="occasionNote" maxLength={80} placeholder={copy.upload.notePlaceholder} />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.upload.tags}
        <Input name="schoolNumbers" placeholder={copy.upload.tagPlaceholder} />
      </label>
      <TurnstileField siteKey={siteKey} action="upload" onToken={upload.onToken} />
      <Button disabled={upload.busy || !upload.token} type="submit">
        {upload.busy ? copy.upload.busy : copy.upload.submit}
      </Button>
    </form>
  );
}
