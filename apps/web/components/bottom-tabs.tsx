"use client";

import Link from "next/link";
import { Images, ImagePlus, Users, UserRound } from "lucide-react";
import { copy } from "@/content/copy";
import type { MemberTab } from "@/lib/member-nav";
import { cn } from "@/lib/utils";
import { useMemberTabs } from "@/view-models/use-member-tabs";

const icons = { archive: Images, add: ImagePlus, batch: Users, me: UserRound } as const satisfies Record<MemberTab["id"], unknown>;

// The phone's main places, within reach of a thumb. Wider screens use the header and its menu instead.
// A tab only hides or shows a link: the server still checks every page it leads to.
export function BottomTabs({ member, passoutYear }: { member: boolean; passoutYear: number | null }) {
  const tabs = useMemberTabs({ member, passoutYear });
  if (tabs.length === 0) return null;
  return (
    <nav
      aria-label={copy.nav.tabsLabel}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface-raised pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {tabs.map((tab) => {
          const Icon = icons[tab.id];
          return (
            <li key={tab.id} className="flex flex-1">
              <Link
                href={tab.href}
                aria-current={tab.current ? "page" : undefined}
                className={cn(
                  "flex min-h-tabs min-w-11 flex-1 flex-col items-center justify-center gap-1 border-t-2 text-small focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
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
