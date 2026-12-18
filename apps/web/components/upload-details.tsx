import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { fieldClass, Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

// The same field look as Input and Textarea, so a select cannot drift from them.
const selectClass = cn(fieldClass, "min-h-11");

export function UploadDetails({ batchYear }: { batchYear: number | null }) {
  return (
    <div className="grid gap-grid-2">
      <p className="text-base text-text">{copy.upload.shared}</p>
      <label className="grid gap-grid-1 text-base text-text">
        {copy.upload.batch}
        <Input key={batchYear ?? "empty"} name="batchYear" inputMode="numeric" defaultValue={batchYear ?? ""} />
      </label>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-base text-text">{copy.upload.details}</summary>
        <div className="grid gap-grid-2 pt-grid-1">
          <label className="grid gap-grid-1 text-base text-text">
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
          <label className="grid gap-grid-1 text-base text-text">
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
          <label className="grid gap-grid-1 text-base text-text">
            {copy.upload.note}
            <Textarea name="occasionNote" maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
          </label>
        </div>
      </details>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-base text-text">{copy.upload.people}</summary>
        <label className="grid gap-grid-1 pt-grid-1 text-base text-text">
          {copy.upload.tags}
          <Input name="schoolNumbers" placeholder={copy.upload.tagPlaceholder} />
        </label>
      </details>
    </div>
  );
}
