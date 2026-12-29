import type { ComponentProps } from "react";
import { X } from "lucide-react";

/** A word in a pill with a cross, which a tap takes away. `label` says so to a screen reader, and holds the word itself. */
export function RemoveChip({ word, label, ...button }: { word: string; label: string } & Pick<ComponentProps<"button">, "onClick" | "disabled" | "ref">) {
  return (
    <button type="button" aria-label={label} className="touch-target rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus" {...button}>
      <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface-raised px-3 py-0.5 text-base text-text">
        {word}
        <X aria-hidden="true" className="size-4 shrink-0" />
      </span>
    </button>
  );
}
