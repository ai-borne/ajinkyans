"use client";

import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/view-models/use-reduced-motion";

const WIDTHS = ["w-1/2", "w-full", "w-full", "w-3/4"] as const;

// Soft bars in the place of text, or one soft box in the place of a photograph, while a screen loads. A screen reader
// hears the one sentence.
export function SoftLines({ words, shape = "lines" }: { words: string; shape?: "lines" | "photograph" }) {
  const pulse = useReducedMotion() ? undefined : "animate-pulse";
  return (
    <div role="status">
      <p className="sr-only">{words}</p>
      <div aria-hidden="true" className="grid gap-grid-2">
        {shape === "photograph" ? <div data-skeleton-line="" className={cn("aspect-[4/3] w-full rounded-md bg-surface-sunken", pulse)} /> : null}
        {WIDTHS.map((width, index) => (
          <div key={index} data-skeleton-line="" className={cn("h-grid-3 rounded-md bg-surface-sunken", width, pulse)} />
        ))}
      </div>
    </div>
  );
}
