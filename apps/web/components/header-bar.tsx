import Link from "next/link";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";

// The bar at the top of every page: the site's name, linking home, and whatever the page puts on the right.
// The member header and the public header both use it, so the two cannot drift apart. It pads itself clear of the
// phone's notch and rounded corners, since the page runs edge to edge (viewport-fit=cover).
// The front page has no placeholder, so fetching it ahead would cost the server a request and gain nothing.
export function HeaderBar({ children }: { children: ReactNode }) {
  return (
    <header className="border-b border-border bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" prefetch={false} className="inline-flex min-h-touch items-center type-heading text-xl text-action">
          {copy.brand}
        </Link>
        {children}
      </div>
    </header>
  );
}
