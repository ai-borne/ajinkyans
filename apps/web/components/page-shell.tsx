import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SiteFooter } from "./site-footer";

// The frame around every page: an optional header, the page in its container, the independence notice, and an
// optional tab bar. The container's classes and the footer's are a pair (the home page asks for tighter spacing).
export function PageShell({
  header,
  tabs,
  className,
  children,
}: {
  header?: ReactNode;
  tabs?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn(className)}>
      {header}
      <div className="peer mx-auto min-h-[70vh] max-w-6xl px-gutter py-8 has-[[data-home]]:min-h-0 has-[[data-home]]:py-4">{children}</div>
      <SiteFooter />
      {tabs}
    </div>
  );
}
