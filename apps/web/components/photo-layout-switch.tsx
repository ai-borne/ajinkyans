"use client";

import { useId } from "react";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUTS } from "@/lib/photo-layout";
import { usePhotoLayout } from "@/view-models/use-photo-layout";
import { layoutChoiceClass } from "./archive-header";
import { Choice } from "./ui/choice";

// Grid or Single, side by side: one group of two radios, so the arrow keys change it and a screen reader hears one choice.
export function PhotoLayoutSwitch() {
  const { layout, choose } = usePhotoLayout();
  const name = useId();
  return (
    <fieldset className="flex shrink-0">
      <legend className="sr-only">{copy.archive.layout}</legend>
      {PHOTO_LAYOUTS.map((value) => (
        <Choice key={value} name={name} value={value} checked={layout === value} onChoose={() => choose(value)} className={layoutChoiceClass[value]}>
          {copy.archive.layouts[value]}
        </Choice>
      ))}
    </fieldset>
  );
}
