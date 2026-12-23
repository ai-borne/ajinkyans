import { FAMILY_LINK_PREFIX } from "./private-paths.ts";

// Cloudflare adds its visitor counter to each page on the way out, and the counter notes the page's address. It leaves a
// page alone that says no-transform, so this is said on the pages that are not to be counted.
const LEAVE_ALONE = "no-transform";
const FIRST_FAILED_STATUS = 400;

/** Keeps the counter off a family link's address, and off a page that was not found or failed. */
export function leaveUncounted(headers: Headers, pathname: string, status: number): void {
  const familyLink = pathname === FAMILY_LINK_PREFIX || pathname.startsWith(`${FAMILY_LINK_PREFIX}/`);
  if (!familyLink && status < FIRST_FAILED_STATUS) return;
  const rule = headers.get("cache-control");
  if (rule?.includes(LEAVE_ALONE)) return;
  headers.set("cache-control", rule ? `${rule}, ${LEAVE_ALONE}` : LEAVE_ALONE);
}
