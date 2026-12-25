import { X } from "lucide-react";
import { copy } from "@/content/copy";
import type { FilterChip } from "@/lib/archive-presentation";

// The filters that are on, in one slim row over the photographs. A tap takes one off. With none on there is no row.
export function FilterChips({ chips }: { chips: (FilterChip & { onRemove: () => void })[] }) {
  if (chips.length === 0) return null;
  return (
    <ul aria-label={copy.archive.filtersOn} data-filter-chips="" className="photo-row">
      {chips.map(({ field, label, onRemove }) => (
        <li key={field}>
          <button type="button" aria-label={copy.archive.removeFilter(label)} onClick={onRemove} className="touch-target rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface-raised px-3 py-0.5 text-base text-text">
              {label}
              <X aria-hidden="true" className="size-4" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
