import { OCCASIONS, PHOTO_HOUSES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const selectClass = "min-h-11 w-full rounded-md border border-border bg-surface-raised px-3 text-base";

export function ArchiveFilters({
  lockedBatch,
  yourBatch,
  scope,
  moreOpen,
  decades,
  decade,
  house,
  occasion,
  schoolNumber,
  onScope,
  onMore,
  onDecade,
  onHouse,
  onOccasion,
  onSchoolNumber,
}: {
  lockedBatch: boolean;
  yourBatch: number | null;
  scope: "yours" | "all";
  moreOpen: boolean;
  decades: number[];
  decade: string;
  house: string;
  occasion: string;
  schoolNumber: string;
  onScope: (scope: "yours" | "all") => void;
  onMore: () => void;
  onDecade: (value: string) => void;
  onHouse: (value: string) => void;
  onOccasion: (value: string) => void;
  onSchoolNumber: (value: string) => void;
}) {
  return (
    <form className="grid gap-3" onSubmit={(event) => event.preventDefault()}>
      <div className="flex flex-wrap gap-2">
        {lockedBatch || yourBatch == null ? null : (
          <Button
            type="button"
            variant={scope === "yours" ? "default" : "outline"}
            className="min-h-11"
            aria-pressed={scope === "yours"}
            onClick={() => onScope("yours")}
          >
            {copy.archive.yourBatch}
          </Button>
        )}
        {lockedBatch ? null : (
          <Button
            type="button"
            variant={scope === "all" ? "default" : "outline"}
            className="min-h-11"
            aria-pressed={scope === "all"}
            onClick={() => onScope("all")}
          >
            {copy.archive.allYears}
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11" aria-expanded={moreOpen} onClick={onMore}>
          {copy.archive.moreFilters}
        </Button>
      </div>
      {moreOpen ? (
        <div className="grid gap-3 sm:grid-cols-2">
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
        </div>
      ) : null}
    </form>
  );
}
