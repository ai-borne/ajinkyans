import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's own class names. These are the names app/globals.css
// adds to the type scale and the 8px spacing grid, so merging keeps "text-small" as a size
// (not a colour) and lets "px-grid-3" replace "px-grid-2". lib/utils.test.ts checks this list
// against globals.css, so the two cannot drift apart.
export const TOKEN_TEXT_SIZES = ["small", "section", "title", "front"];
export const TOKEN_GRID_STEPS = ["grid-1", "grid-2", "grid-3", "grid-4", "grid-6", "grid-8"];

const twMerge = extendTailwindMerge({
  extend: { theme: { text: TOKEN_TEXT_SIZES, spacing: TOKEN_GRID_STEPS } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
