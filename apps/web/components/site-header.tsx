"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { copy } from "@/content/copy";
import { memberNav } from "@/lib/member-nav";
import { cn } from "@/lib/utils";
import { SignOutButton, SiteMenu } from "./site-menu";
import { Button } from "./ui/button";

export function SiteHeader({
  role,
  open,
  signedIn,
  hasProfile,
  unread,
  vouchingEnabled,
  captainReview,
}: {
  role: string | null;
  open: boolean;
  signedIn: boolean;
  hasProfile: boolean;
  unread: number;
  vouchingEnabled: boolean;
  captainReview: boolean;
}) {
  const pathname = usePathname();
  const nav = open ? memberNav({ role: role ?? "", vouchingEnabled, unread, pathname, captainReview }) : null;
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="inline-flex min-h-11 items-center font-serif text-xl text-action">
          {copy.brand}
        </Link>
        {nav ? (
          <div className="flex shrink-0 items-center gap-2">
            {/* On a phone the Add tab at the bottom does this job. */}
            <Button asChild className={cn("max-md:hidden", nav.add.current && "underline decoration-2 underline-offset-4")}>
              <Link href={nav.add.href} aria-current={nav.add.current ? "page" : undefined}>
                {nav.add.label}
              </Link>
            </Button>
            <SiteMenu items={nav.menu} />
          </div>
        ) : (
          <nav className="flex flex-wrap items-center justify-end gap-2 text-base">
            {hasProfile ? (
              <Link className="inline-flex min-h-11 items-center" href="/waiting">
                {copy.nav.waiting}
              </Link>
            ) : signedIn ? (
              <Link className="inline-flex min-h-11 items-center" href="/onboarding">
                {copy.home.finish}
              </Link>
            ) : (
              <Link className="inline-flex min-h-11 items-center" href="/login">
                {copy.signIn}
              </Link>
            )}
            {hasProfile ? <SignOutButton label={copy.signOut} /> : null}
          </nav>
        )}
      </div>
    </header>
  );
}
