import { copy } from "@/content/copy";

export function uploadSavedCopy(count: number): string {
  if (count === 1) return copy.upload.addedHeld;
  return copy.upload.addedManyHeld(count);
}
