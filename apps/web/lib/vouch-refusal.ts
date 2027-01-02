import { DB_ERROR_CODES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

/** The reasons vouch_by_server gives in the database that a member can do something about, and how the app says each. */
export const REFUSALS: Readonly<Record<string, string>> = {
  "you cannot vouch for yourself": apiErrors.vouchSelf,
  "only a vouched alumnus can vouch": apiErrors.vouchNotYet,
  "already vouched": apiErrors.vouchedAlready,
  "too many vouches today": apiErrors.vouchDayFull,
  "too soon to vouch": apiErrors.vouchTooSoon,
};

/** What to tell the member, or null when it is no reason of theirs and something broke. */
export function vouchRefusal({ code, message }: { code: string; message: string }): string | null {
  // Two members vouched at the same moment, and the other was first.
  if (code === DB_ERROR_CODES.duplicate) return apiErrors.vouchedAlready;
  return Object.hasOwn(REFUSALS, message) ? (REFUSALS[message] ?? null) : null;
}
