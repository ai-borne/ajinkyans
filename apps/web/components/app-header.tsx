"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { copy } from "@/content/copy";
import type { PlaceholderTone } from "@/lib/photo-placeholder";
import { cn } from "@/lib/utils";
import { useAppHeader, type AppHeaderMember } from "@/view-models/use-app-header";
import { useMemberTabs } from "@/view-models/use-member-tabs";
import { useOwnOutline } from "@/view-models/use-own-outline";
import { HeaderBar } from "./header-bar";
import { tabIcons } from "./tab-icons";

// Tailwind finds a class only when it is written out in full, so each tone is spelled out here.
const toneClass: Record<PlaceholderTone, string> = {
  "placeholder-1": "bg-placeholder-1",
  "placeholder-2": "bg-placeholder-2",
  "placeholder-3": "bg-placeholder-3",
  "placeholder-4": "bg-placeholder-4",
  "placeholder-5": "bg-placeholder-5",
};

const control =
  "inline-flex min-h-touch min-w-touch items-center justify-center rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus";

// A member's header: the brand, the four tabs on a wide screen (a phone has them at the bottom), the bell with the
// unread count, and the avatar that opens Settings.
export function AppHeader({ member, unread }: { member: AppHeaderMember; unread: number }) {
  const tabs = useMemberTabs({ member: true, passoutYear: member.passoutYear });
  const { bell, avatar } = useAppHeader({ member, unread });
  useOwnOutline([...tabs.map(({ href }) => href), bell.href]);
  return (
    <HeaderBar>
      <nav aria-label={copy.nav.tabsLabel} className="max-md:hidden">
        <ul className="flex items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tabIcons[tab.id];
            return (
              <li key={tab.id}>
                <Link
                  href={tab.href}
                  aria-current={tab.current ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-touch items-center gap-2 rounded-md px-3 text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus",
                    tab.current ? "font-medium text-action" : "text-text-muted",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        <Link href={bell.href} aria-label={bell.label} className={cn(control, "relative text-text")}>
          <Bell aria-hidden="true" className="size-6" />
          {bell.badge ? (
            <span
              data-badge=""
              aria-hidden="true"
              className="absolute top-0 right-0 inline-flex h-badge min-w-badge items-center justify-center rounded-full bg-badge px-1 text-small leading-none font-medium text-on-badge"
            >
              {bell.badge}
            </span>
          ) : null}
        </Link>
        <Link href={avatar.href} aria-label={avatar.label} className={control}>
          <span
            data-avatar=""
            aria-hidden="true"
            className={cn("inline-flex size-avatar items-center justify-center rounded-full text-small font-medium text-text", toneClass[avatar.tone])}
          >
            {avatar.initials}
          </span>
        </Link>
      </div>
    </HeaderBar>
  );
}
