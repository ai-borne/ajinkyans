import type { PlaceholderTone } from "@/lib/photo-placeholder";

// The one soft colour behind a photograph, or a member's initials. Tailwind finds a class only when it is written out in full,
// so each tone is spelled out here.
export const placeholderClass: Record<PlaceholderTone, string> = {
  "placeholder-1": "bg-placeholder-1",
  "placeholder-2": "bg-placeholder-2",
  "placeholder-3": "bg-placeholder-3",
  "placeholder-4": "bg-placeholder-4",
  "placeholder-5": "bg-placeholder-5",
};
