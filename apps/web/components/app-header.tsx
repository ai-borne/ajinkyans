"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useAppHeader, type AppHeaderMember } from "@/view-models/use-app-header";
import { useMemberTabs } from "@/view-models/use-member-tabs";
import { useOwnOutline } from "@/view-models/use-own-outline";
import { usePhotoTools } from "@/view-models/use-photo-tools";
import { HeaderBar } from "./header-bar";
import { headerControl } from "./header-control";
import { PhotoTools } from "./photo-tools";
import { placeholderClass } from "./placeholder-class";
import { tabIcons } from "./tab-icons";

// A member's header: the brand, the three tabs on a wide screen (a phone has them at the bottom), the bell with the
// unread count, and the avatar that opens Settings, ringed while Settings is open. Over photographs it also has their buttons.
export function AppHeader({ member, unread }: { member: AppHeaderMember; unread: number }) {
  const tabs = useMemberTabs({ memberId: member.id, passoutYear: member.passoutYear });
  const { bell, avatar } = useAppHeader({ member, unread });
  const { title, tools } = usePhotoTools();
  useOwnOutline([...tabs.map(({ href }) => href), bell.href, avatar.href]);
  return (
    <HeaderBar title={title} crowded={tools.length > 0}>
      <nav aria-label={copy.nav.tabsLabel} className="max-md:hidden">
        <ul className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tabIcons[tab.id];
            return (
              <li key={tab.id}>
                <Link
                  href={tab.href}
                  onClick={tab.onOpen}
                  aria-current={tab.current ? "page" : undefined}
                  className={cn(
                    "touch-target gap-2 rounded-md px-3 text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus",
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
      <div className="flex flex-wrap items-center justify-end md:gap-2 max-md:ml-auto">
        <PhotoTools tools={tools} />
        <Link href={bell.href} aria-label={bell.label} className={cn(headerControl, "relative p-3 text-text")}>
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
        <Link href={avatar.href} aria-label={avatar.label} aria-current={avatar.current ? "page" : undefined} className={headerControl}>
          <span
            data-avatar=""
            aria-hidden="true"
            className={cn(
              "inline-flex size-avatar items-center justify-center rounded-full text-small font-medium text-text",
              placeholderClass[avatar.tone],
              avatar.current && "ring-2 ring-action ring-offset-2 ring-offset-surface",
            )}
          >
            {avatar.initials}
          </span>
        </Link>
      </div>
    </HeaderBar>
  );
}
