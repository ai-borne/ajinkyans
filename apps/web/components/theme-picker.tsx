"use client";

import { useId } from "react";
import { copy } from "@/content/copy";
import { THEME_CHOICES } from "@/lib/theme";
import { useTheme } from "@/view-models/use-theme";
import { Choice } from "./ui/choice";

// Light, Dark or System, as three buttons that act as one radio group. The picked one is filled, and the radio's own
// state is what a screen reader hears. Its heading is the Settings section it sits in. The choice is saved on this
// device only (view-models/use-theme.ts).
export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  const hintId = useId();
  return (
    <div className="grid max-w-reading gap-grid-2">
      <fieldset aria-describedby={hintId} className="grid gap-grid-1">
        <legend className="mb-grid-1 text-base text-text">{copy.theme.legend}</legend>
        <div className="flex flex-wrap gap-grid-1">
          {THEME_CHOICES.map((value) => (
            <Choice key={value} name="theme" value={value} checked={choice === value} onChoose={() => setChoice(value)} className="flex-1 justify-center">
              {copy.theme[value]}
            </Choice>
          ))}
        </div>
      </fieldset>
      <p id={hintId} className="text-small text-text-muted">
        {copy.theme.hint}
      </p>
    </div>
  );
}
