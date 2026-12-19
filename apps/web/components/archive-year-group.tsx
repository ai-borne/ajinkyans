import type { ReactNode } from "react";
import { TILE_GAP } from "@/lib/gallery-layout";

// One year's photographs, or one list with no heading. The tiles carry their own sizes from the layout, so this only
// sets them in a wrapping row with the gap the layout counted.
export function ArchiveYearGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="grid gap-grid-2">
      {label === undefined ? null : <h2 className="text-2xl text-heading">{label}</h2>}
      <ul className="flex flex-wrap items-start" style={{ gap: TILE_GAP }}>
        {children}
      </ul>
    </section>
  );
}
