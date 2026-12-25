"use client";

import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { UploadDetails as Words } from "@/lib/upload-form-data";
import { useUploadBatch } from "@/view-models/use-upload-batch";
import { Button } from "./ui/button";
import { Disclosure } from "./ui/disclosure";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { Textarea } from "./ui/textarea";

const field = "grid gap-grid-1 text-base text-text";

// What is said of the photographs: the caption first, then the batch, and the rest under one line. `words` are those of an upload that is
// going on, for when the sheet is opened again. Otherwise only the batch may be filled in.
export function UploadDetails({ batchYear, words }: { batchYear: number | null; words: Words | null }) {
  const batch = useUploadBatch(words?.batchYear ?? String(batchYear ?? ""));
  return (
    <div className="grid gap-grid-2">
      <label className={field}>
        {copy.upload.note}
        <Textarea name="occasionNote" rows={2} defaultValue={words?.occasionNote ?? ""} maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
      </label>
      {batch.onOneLine ? (
        <div className="flex items-center justify-between gap-grid-1 text-base text-text">
          <p>{copy.upload.batchLine(batch.year)}</p>
          <input type="hidden" name="batchYear" value={batch.year} />
          <Button type="button" variant="ghost" className="text-action" aria-label={copy.upload.changeBatch} onClick={batch.change}>
            {copy.upload.change}
          </Button>
        </div>
      ) : (
        <label className={field}>
          {copy.upload.batch}
          <Input name="batchYear" inputMode="numeric" autoFocus={batch.changing} value={batch.year} onChange={(event) => batch.onYear(event.target.value)} />
        </label>
      )}
      <Disclosure label={copy.upload.details}>
        <div className="grid gap-grid-2 pt-grid-1">
          <label className={field}>
            {copy.upload.house}
            <Select name="house" defaultValue={words?.house ?? ""}>
              <option value="">{copy.none}</option>
              {PHOTO_HOUSES.map((house) => (
                <option key={house.value} value={house.value}>
                  {house.label}
                </option>
              ))}
            </Select>
          </label>
          <label className={field}>
            {copy.upload.occasion}
            <Select name="occasion" defaultValue={words?.occasion ?? ""}>
              <option value="">{copy.none}</option>
              {OCCASIONS.map((occasion) => (
                <option key={occasion.value} value={occasion.value}>
                  {occasion.label}
                </option>
              ))}
            </Select>
          </label>
          <label className={field}>
            {copy.upload.tags}
            <Input name="schoolNumbers" defaultValue={words?.schoolNumbers ?? ""} placeholder={copy.upload.tagPlaceholder} />
          </label>
        </div>
      </Disclosure>
    </div>
  );
}
