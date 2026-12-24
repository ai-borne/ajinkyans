import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// Shared with textarea.tsx through fieldClass, so the two cannot drift apart.
export const fieldClass =
  "flex w-full min-w-0 rounded-md border border-border bg-surface-raised px-grid-2 text-base text-text placeholder:text-text-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface aria-invalid:border-action disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-surface disabled:text-disabled-text disabled:placeholder:text-disabled-text";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClass, "min-h-touch", className)} {...props} />;
}
