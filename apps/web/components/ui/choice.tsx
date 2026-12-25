import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const choiceClass =
  "flex min-h-touch cursor-pointer items-center rounded-md border border-border bg-surface-raised px-grid-2 text-base text-text has-[:checked]:border-action has-[:checked]:bg-action has-[:checked]:font-medium has-[:checked]:text-on-action has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface forced-colors:has-[:checked]:outline-4";

// One of a group of choices, drawn as a button that fills when it is picked. Inside is a real radio, so the browser keeps the
// group to one choice and a screen reader hears it as one. The group gives every choice the same name.
export function Choice({
  name,
  value,
  checked,
  onChoose,
  className,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChoose: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(choiceClass, className)}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChoose} className="sr-only" />
      {children}
    </label>
  );
}
