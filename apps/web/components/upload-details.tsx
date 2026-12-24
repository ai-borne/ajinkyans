import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { Textarea } from "./ui/textarea";

export function UploadDetails({ batchYear }: { batchYear: number | null }) {
  return (
    <div className="grid gap-grid-2">
      <p className="text-base text-text">{copy.upload.shared}</p>
      <label className="grid gap-grid-1 text-base text-text">
        {copy.upload.batch}
        <Input key={batchYear ?? "empty"} name="batchYear" inputMode="numeric" defaultValue={batchYear ?? ""} />
      </label>
      <details>
        <summary className="flex min-h-touch cursor-pointer items-center text-base text-text">{copy.upload.details}</summary>
        <div className="grid gap-grid-2 pt-grid-1">
          <label className="grid gap-grid-1 text-base text-text">
            {copy.upload.house}
            <Select name="house" defaultValue="">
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
            <Select name="occasion" defaultValue="">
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
            <Textarea name="occasionNote" maxLength={OCCASION_NOTE_MAX} placeholder={copy.upload.notePlaceholder} />
          </label>
        </div>
      </details>
      <details>
        <summary className="flex min-h-touch cursor-pointer items-center text-base text-text">{copy.upload.people}</summary>
        <label className="grid gap-grid-1 pt-grid-1 text-base text-text">
          {copy.upload.tags}
          <Input name="schoolNumbers" placeholder={copy.upload.tagPlaceholder} />
        </label>
      </details>
    </div>
  );
}
