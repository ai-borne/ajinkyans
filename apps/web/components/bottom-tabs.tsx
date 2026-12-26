"use client";

import Link from "next/link";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useMemberTabs } from "@/view-models/use-member-tabs";
import { tabIcons } from "./tab-icons";

// The phone's three places, within reach of a thumb, padded clear of the home indicator. Wider screens show the same
// list in the header. A tab only hides or shows a link: the server still checks every page it leads to.
export function BottomTabs({ memberId, passoutYear }: { memberId: string | null; passoutYear: number | null }) {
  const tabs = useMemberTabs({ memberId, passoutYear });
  if (tabs.length === 0) return null;
  return (
    <nav
      aria-label={copy.nav.tabsLabel}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-surface-raised pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:hidden"
    >
      <ul className="flex">
        {tabs.map((tab) => {
          const Icon = tabIcons[tab.id];
          return (
            <li key={tab.id} className="flex flex-1">
              <Link
                href={tab.href}
                onClick={tab.onOpen}
                aria-current={tab.current ? "page" : undefined}
                className={cn(
                  "flex min-h-tabs min-w-touch flex-1 flex-col items-center justify-center gap-1 border-t-2 tab-label focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  tab.current ? "border-action font-medium text-action" : "border-transparent text-text-muted",
                )}
              >
                <Icon aria-hidden="true" className="size-6" />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
