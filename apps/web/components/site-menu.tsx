"use client";

import { useRef } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import type { MemberNavItem } from "@/lib/member-nav";
import { cn } from "@/lib/utils";

export function SignOutButton({ label, className }: { label: string; className?: string }) {
  return (
    <form action="/auth/sign-out" method="post">
      <button className={cn("inline-flex min-h-11 items-center text-base text-maroon-800", className)} type="submit">
        {label}
      </button>
    </form>
  );
}

export function SiteMenu({ items }: { items: MemberNavItem[] }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (menuRef.current) menuRef.current.open = false;
  };
  return (
    <details ref={menuRef} className="relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-md border border-maroon-800/20 bg-white px-4 text-base text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon-800 [&::-webkit-details-marker]:hidden">
        {copy.nav.menu}
      </summary>
      <div className="absolute right-0 z-20 mt-2 grid w-56 rounded-md border border-maroon-800/20 bg-cream-50 p-2">
        {items.map((item) =>
          item.kind === "sign-out" ? (
            <SignOutButton key={item.id} label={item.label} className="w-full justify-start rounded-md px-3 text-left" />
          ) : (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-md px-3 text-base",
                item.current ? "font-medium text-maroon-800" : "text-ink-900",
              )}
              onClick={close}
            >
              {item.label}
            </Link>
          ),
        )}
      </div>
    </details>
  );
}
