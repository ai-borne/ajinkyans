import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex min-h-11 w-full rounded-md border border-maroon-800/20 bg-white px-3 text-base text-ink-900 outline-none placeholder:text-ink-900/40 focus-visible:ring-2 focus-visible:ring-maroon-800",
        className,
      )}
      {...props}
    />
  );
}
