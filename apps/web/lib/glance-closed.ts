import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";

export function glanceClosedCopy(input: { hasCookie: boolean; notice: string | null }): string {
  if (input.notice === "limited") return apiErrors.glanceLimited;
  if (input.notice === "replaced" || input.hasCookie) return copy.glance.missing;
  return copy.glance.useLink;
}
