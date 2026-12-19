import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Input } from "./ui/input";

const selectClass = "min-h-11 w-full rounded-md border border-border bg-surface-raised px-3 text-base";

// The Filter sheet's four choices. Each one applies as soon as it is changed.
export function ArchiveFilters({
  decades,
  decade,
  house,
  occasion,
  schoolNumber,
  onDecade,
  onHouse,
  onOccasion,
  onSchoolNumber,
}: {
  decades: number[];
  decade: string;
  house: string;
  occasion: string;
  schoolNumber: string;
  onDecade: (value: string) => void;
  onHouse: (value: string) => void;
  onOccasion: (value: string) => void;
  onSchoolNumber: (value: string) => void;
}) {
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
      <label className="grid gap-1 text-base">
        {copy.archive.decade}
        <select className={selectClass} value={decade} onChange={(event) => onDecade(event.target.value)}>
          <option value="">{copy.any}</option>
          {decades.map((value) => (
            <option key={value} value={value}>
              {value}s
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.house}
        <select className={selectClass} value={house} onChange={(event) => onHouse(event.target.value)}>
          <option value="">{copy.any}</option>
          {PHOTO_HOUSES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.occasion}
        <select className={selectClass} value={occasion} onChange={(event) => onOccasion(event.target.value)}>
          <option value="">{copy.any}</option>
          {OCCASIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.schoolNumber}
        <Input inputMode="numeric" value={schoolNumber} onChange={(event) => onSchoolNumber(event.target.value)} />
      </label>
    </form>
  );
}
