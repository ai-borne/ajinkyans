import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const selectClass = "min-h-11 w-full rounded-md border border-maroon-800/20 bg-white px-3 text-base";

export function UploadDetails({ batchYear }: { batchYear: number | null }) {
  return (
    <div className="grid gap-4">
      <p className="text-base text-ink-900">{copy.upload.shared}</p>
      <label className="grid gap-1 text-base">
        {copy.upload.batch}
        <Input key={batchYear ?? "empty"} name="batchYear" inputMode="numeric" defaultValue={batchYear ?? ""} />
      </label>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-base">{copy.upload.details}</summary>
        <div className="grid gap-4 pt-3">
          <label className="grid gap-1 text-base">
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
          <label className="grid gap-1 text-base">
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
          <label className="grid gap-1 text-base">
            {copy.upload.note}
            <Textarea name="occasionNote" maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
          </label>
        </div>
      </details>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-base">{copy.upload.people}</summary>
        <label className="grid gap-1 pt-3 text-base">
          {copy.upload.tags}
          <Input name="schoolNumbers" placeholder={copy.upload.tagPlaceholder} />
        </label>
      </details>
    </div>
  );
}
