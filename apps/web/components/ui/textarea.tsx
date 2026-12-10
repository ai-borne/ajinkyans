import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-24 w-full rounded-md border border-maroon-800/20 bg-white px-3 py-2 text-base text-ink-900 outline-none placeholder:text-ink-900/40 focus-visible:ring-2 focus-visible:ring-maroon-800",
        className,
      )}
      {...props}
    />
  );
}
