import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// The title of a part of a page, or of a sheet over it: always a step smaller than the page's own.
export function SectionTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-section text-heading", className)} {...props} />;
}
