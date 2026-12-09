import type { ReactNode } from "react";

const several = "grid grid-cols-2 gap-3 sm:grid-cols-3";
const single = "grid grid-cols-1 gap-3";

export function ArchiveYearGroup({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl text-maroon-950">{label}</h2>
      <ul className={count === 1 ? single : several}>{children}</ul>
    </section>
  );
}
