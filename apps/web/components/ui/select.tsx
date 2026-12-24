import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "./input";

// The browser's own list to choose from, in the same field as Input and Textarea. Safari keeps a list it draws itself at 25px
// however tall it is told to be, so the field is ours, with its own arrow, and only the list that opens is the browser's.
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative grid grid-cols-1">
      <select className={cn(fieldClass, "min-h-touch cursor-pointer appearance-none truncate pr-grid-6", className)} {...props} />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-grid-2 size-5 -translate-y-1/2 text-text-muted" />
    </span>
  );
}
