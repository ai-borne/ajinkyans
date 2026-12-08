import type { ReactNode } from "react";

export function ArchiveYearGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl text-maroon-950">{label}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</ul>
    </section>
  );
}
