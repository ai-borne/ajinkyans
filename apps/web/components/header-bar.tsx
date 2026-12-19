import Link from "next/link";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";

// The bar at the top of every page: the site's name, linking home, and whatever the page puts on the right.
// The member header and the public header both use it, so the two cannot drift apart.
export function HeaderBar({ children }: { children: ReactNode }) {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="inline-flex min-h-11 items-center type-heading text-xl text-action">
          {copy.brand}
        </Link>
        {children}
      </div>
    </header>
  );
}
