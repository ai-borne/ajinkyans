import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Input } from "./ui/input";
import { Select } from "./ui/select";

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
        <Select value={decade} onChange={(event) => onDecade(event.target.value)}>
          <option value="">{copy.any}</option>
          {decades.map((value) => (
            <option key={value} value={value}>
              {copy.archive.decadeName(value)}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.house}
        <Select value={house} onChange={(event) => onHouse(event.target.value)}>
          <option value="">{copy.any}</option>
          {PHOTO_HOUSES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.occasion}
        <Select value={occasion} onChange={(event) => onOccasion(event.target.value)}>
          <option value="">{copy.any}</option>
          {OCCASIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid gap-1 text-base">
        {copy.archive.schoolNumber}
        <Input inputMode="numeric" value={schoolNumber} onChange={(event) => onSchoolNumber(event.target.value)} />
      </label>
    </form>
  );
}
