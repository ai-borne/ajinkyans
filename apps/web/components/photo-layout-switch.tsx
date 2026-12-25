"use client";

import { useId } from "react";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUTS, type PhotoLayout } from "@/lib/photo-layout";
import { cn } from "@/lib/utils";
import { usePhotoLayout } from "@/view-models/use-photo-layout";
import { Choice } from "./ui/choice";

// The two halves, drawn as one.
const half = "min-w-touch justify-center px-3";
const choiceClass: Record<PhotoLayout, string> = { grid: cn(half, "rounded-r-none border-r-0"), single: cn(half, "rounded-l-none") };

// Grid or Single, side by side, for the family link: one group of two radios, so the arrow keys change it and a screen reader hears one
// choice. A member has one button for it in the top bar.
export function PhotoLayoutSwitch() {
  const { layout, choose } = usePhotoLayout();
  const name = useId();
  return (
    <fieldset className="flex shrink-0">
      <legend className="sr-only">{copy.archive.layout}</legend>
      {PHOTO_LAYOUTS.map((value) => (
        <Choice key={value} name={name} value={value} checked={layout === value} onChoose={() => choose(value)} className={choiceClass[value]}>
          {copy.archive.layouts[value]}
        </Choice>
      ))}
    </fieldset>
  );
}
