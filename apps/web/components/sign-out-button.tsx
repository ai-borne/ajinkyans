"use client";

import { cn } from "@/lib/utils";
import { useSignOut } from "@/view-models/use-sign-out";

// Signing out is a POST to the auth route, never a link, so a page or an image elsewhere cannot sign anyone out. It is a plain
// form, so it works before the script does; the page it leads to then wipes the photographs kept on the device.
export function SignOutButton({ label, className }: { label: string; className?: string }) {
  const { onSubmit } = useSignOut();
  return (
    <form action="/auth/sign-out" method="post" onSubmit={(event) => void onSubmit(event)}>
      <button className={cn("inline-flex min-h-touch items-center text-base text-action", className)} type="submit">
        {label}
      </button>
    </form>
  );
}
