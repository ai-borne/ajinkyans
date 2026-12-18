"use client";

import { useRef } from "react";
import Link from "next/link";
import { copy } from "@/content/copy";
import type { MemberNavItem } from "@/lib/member-nav";
import { cn } from "@/lib/utils";

export function SignOutButton({ label, className }: { label: string; className?: string }) {
  return (
    <form action="/auth/sign-out" method="post">
      <button className={cn("inline-flex min-h-11 items-center text-base text-action", className)} type="submit">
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
      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-md border border-border bg-surface-raised px-4 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
        {copy.nav.menu}
      </summary>
      <div className="absolute right-0 z-20 mt-2 grid w-56 rounded-md border border-border bg-surface p-2">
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
                item.current ? "font-medium text-action" : "text-text",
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
