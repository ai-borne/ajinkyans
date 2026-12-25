import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SiteFooter } from "./site-footer";

// The frame around every page: an optional header, the page in its container, the footer with the independence notice, and an
// optional tab bar. The classes that look for data-home are the home page's: tighter spacing, and a page at least as tall as the
// screen (svh: as it is with the browser's own bars showing), whose spare room goes to the page, so the footer is at the bottom.
export function PageShell({
  header,
  tabs,
  className,
  footer = true,
  notice,
  children,
}: {
  header?: ReactNode;
  tabs?: ReactNode;
  className?: string;
  // A member's screens have no footer: a list there goes on as it is read, and Settings holds what the footer says.
  footer?: boolean;
  // The footer's sentence, when a page has its own in place of the independence notice.
  notice?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("has-[[data-home]]:flex has-[[data-home]]:min-h-svh has-[[data-home]]:flex-col", className)}>
      {header}
      <div className="peer mx-auto min-h-[70vh] w-full max-w-6xl px-gutter py-8 photo-page-room has-[[data-home]]:flex has-[[data-home]]:min-h-0 has-[[data-home]]:grow has-[[data-home]]:py-4">
        {children}
      </div>
      {footer ? <SiteFooter notice={notice} /> : null}
      {tabs}
    </div>
  );
}
