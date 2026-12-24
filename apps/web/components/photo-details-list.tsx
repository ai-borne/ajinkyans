import { Fragment } from "react";
import { cn } from "@/lib/utils";
import type { PhotoDetailRow } from "@/view-models/photo-details";

// A photograph's details as label and value pairs. The viewer's details sheet and the photograph's own page both draw
// them with this, so the two always say the same thing in the same order.
export function PhotoDetailsList({ rows }: { rows: readonly PhotoDetailRow[] }) {
  return (
    <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-grid-2 gap-y-grid-1 text-base">
      {rows.map((row) => (
        <Fragment key={row.key}>
          <dt className="text-text-muted">{row.label}</dt>
          <dd className={cn("text-text", row.key === "held" && "font-medium")}>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
