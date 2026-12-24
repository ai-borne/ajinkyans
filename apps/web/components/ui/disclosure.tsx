import type { ReactNode } from "react";
import { Arrow } from "./arrow";

// One line that opens more fields under it, with the arrow of a list to choose from, in the same place. The browser opens and
// closes it, so it works before any script has run. Older Safari draws a small triangle of its own, which is hidden.
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-touch cursor-pointer items-center justify-between gap-grid-1 pr-grid-2 text-base text-text [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{label}</span>
        <Arrow className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
      </summary>
      {children}
    </details>
  );
}
