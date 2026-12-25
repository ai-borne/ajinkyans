import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { UploadDetails as Words } from "@/lib/upload-form-data";
import { Disclosure } from "./ui/disclosure";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { Textarea } from "./ui/textarea";

// `words` are those of an upload that is going on, for when the sheet is opened again. Otherwise only the batch may be filled in.
export function UploadDetails({ batchYear, words }: { batchYear: number | null; words: Words | null }) {
  return (
    <div className="grid gap-grid-2">
      <p className="text-base text-text">{copy.upload.shared}</p>
      <label className="grid gap-grid-1 text-base text-text">
        {copy.upload.batch}
        <Input name="batchYear" inputMode="numeric" defaultValue={words?.batchYear ?? batchYear ?? ""} />
      </label>
      <Disclosure label={copy.upload.details}>
        <div className="grid gap-grid-2 pt-grid-1">
          <label className="grid gap-grid-1 text-base text-text">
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
          <label className="grid gap-grid-1 text-base text-text">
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
          <label className="grid gap-grid-1 text-base text-text">
            {copy.upload.note}
            <Textarea name="occasionNote" defaultValue={words?.occasionNote ?? ""} maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
          </label>
        </div>
      </Disclosure>
      <Disclosure label={copy.upload.people}>
        <label className="grid gap-grid-1 pt-grid-1 text-base text-text">
          {copy.upload.tags}
          <Input name="schoolNumbers" defaultValue={words?.schoolNumbers ?? ""} placeholder={copy.upload.tagPlaceholder} />
        </label>
      </Disclosure>
    </div>
  );
}
