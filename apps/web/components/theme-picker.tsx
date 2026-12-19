"use client";

import { useId } from "react";
import { copy } from "@/content/copy";
import { THEME_CHOICES } from "@/lib/theme";
import { useTheme } from "@/view-models/use-theme";

// Light, Dark or System, as three buttons that act as one radio group. The picked one is filled, and the radio's own
// state is what a screen reader hears. The choice is saved on this device only (view-models/use-theme.ts).
export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  const hintId = useId();
  return (
    <section className="grid max-w-xl gap-grid-2">
      <h2 className="text-2xl text-heading">{copy.theme.title}</h2>
      <fieldset aria-describedby={hintId} className="grid gap-grid-1">
        <legend className="mb-grid-1 text-base text-text">{copy.theme.legend}</legend>
        <div className="grid grid-cols-3 gap-grid-1">
          {THEME_CHOICES.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-border bg-surface-raised px-grid-2 text-base text-text has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:font-medium has-[:checked]:text-on-action has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface"
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={choice === value}
                onChange={() => setChoice(value)}
                className="sr-only"
              />
              {copy.theme[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <p id={hintId} className="text-small text-text-muted">
        {copy.theme.hint}
      </p>
    </section>
  );
}
