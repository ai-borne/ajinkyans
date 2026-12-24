import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// A page's one title. Its size changes with the screen's width in app/globals.css, for every page at once.
export function PageTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h1 className={cn("text-title text-heading", className)} {...props} />;
}
