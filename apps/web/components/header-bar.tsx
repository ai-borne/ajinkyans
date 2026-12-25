import Link from "next/link";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";

// The bar at the top of every page: the site's name, linking home, and whatever the page puts on the right.
// The member header and the public header both use it, so the two cannot drift apart. It pads itself clear of the
// phone's notch and rounded corners, since the page runs edge to edge (viewport-fit=cover).
// The front page has no placeholder, so fetching it ahead would cost the server a request and gain nothing.
// `title` says what is on the screen, where the page itself does not. A phone and a tablet have room for it or the name, and not both.
// `crowded` is for a header with many buttons: on a phone its words take only the room that is left, so that a phone's own wider letters,
// shown until the app's arrive, cannot push the buttons down a line and the page with them.
export function HeaderBar({ title = null, crowded = false, children }: { title?: string | null; crowded?: boolean; children: ReactNode }) {
  return (
    <header className="border-b border-border-subtle bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-grid-1 px-gutter py-3">
        <div className={cn("flex items-center gap-x-grid-2", crowded && "max-md:min-w-0 max-md:grow max-md:basis-18 max-md:*:min-w-0 max-md:*:overflow-hidden")}>
          <Link href="/" prefetch={false} className={cn("touch-target type-heading bar-words text-action", title && "max-lg:hidden")}>
            {copy.brand}
          </Link>
          {title ? (
            <p aria-hidden="true" className="type-heading bar-words whitespace-nowrap text-heading">
              {title}
            </p>
          ) : null}
        </div>
        {children}
      </div>
    </header>
  );
}
