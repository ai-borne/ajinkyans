import { copy } from "@/content/copy";
import type { FilterChip } from "@/lib/archive-presentation";
import { RemoveChip } from "./ui/remove-chip";

// The filters that are on, in one slim row over the photographs. A tap takes one off. With none on there is no row.
export function FilterChips({ chips }: { chips: (FilterChip & { onRemove: () => void })[] }) {
  if (chips.length === 0) return null;
  return (
    <ul aria-label={copy.archive.filtersOn} data-filter-chips="" className="photo-row">
      {chips.map(({ field, label, onRemove }) => (
        <li key={field}>
          <RemoveChip word={label} label={copy.archive.removeFilter(label)} onClick={onRemove} />
        </li>
      ))}
    </ul>
  );
}
