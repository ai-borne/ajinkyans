"use client";

import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { useUpload } from "@/view-models/use-upload";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const selectClass = "h-10 rounded-md border border-maroon-800/20 bg-white px-3";

function rowStatus(row: { status: string; error: string | null }) {
  if (row.status === "error") return row.error ?? copy.upload.rowFailed;
  if (row.status === "done") return copy.upload.added;
  return copy.upload.busy;
}

export function UploadForm({ siteKey, batchYear }: { siteKey: string; batchYear: number | null }) {
  const upload = useUpload(siteKey);
  return (
    <form
      className="grid max-w-xl gap-4"
      onSubmit={upload.onSubmit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        upload.onFiles(event.dataTransfer.files);
      }}
    >
      <div className="grid gap-2 rounded-md border border-dashed border-maroon-800/30 bg-cream-50 p-4">
        <p className="text-sm text-ink-900/80">{copy.upload.drop}</p>
        <label className="grid gap-1 text-sm">
          {copy.upload.file}
          <Input
            key={upload.picker}
            name="file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple
            onChange={(event) => upload.onFiles(event.target.files ?? [])}
          />
        </label>
      </div>
      <p className="text-sm text-ink-900/70">{copy.upload.date}</p>
      {upload.rows.length > 0 ? (
        <ul className="grid gap-1 text-sm text-ink-900">
          {upload.rows.map((row) => (
            <li key={row.id}>
              {row.name} {rowStatus(row)}
            </li>
          ))}
        </ul>
      ) : null}
      <label className="grid gap-1 text-sm">
        {copy.upload.batch}
        <Input key={batchYear ?? "empty"} name="batchYear" inputMode="numeric" defaultValue={batchYear ?? ""} />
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
        <Textarea name="occasionNote" maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
      </label>
      <label className="grid gap-1 text-sm">
        {copy.upload.tags}
        <Input name="schoolNumbers" placeholder={copy.upload.tagPlaceholder} />
      </label>
      <TurnstileField
        siteKey={siteKey}
        action="upload"
        execution="execute"
        onToken={upload.onToken}
        onReady={upload.onReady}
      />
      <Button disabled={upload.busy || upload.files.length === 0 || !siteKey} type="submit">
        {upload.busy ? copy.upload.busy : copy.upload.submit}
      </Button>
    </form>
  );
}
