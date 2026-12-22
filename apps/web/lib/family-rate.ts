import { FAMILY_GUESS_LIMIT, FAMILY_GUESS_WINDOW_MS } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

export function recentFamilyFailures(
  failures: readonly { clientHash: string; at: number }[],
  clientHash: string,
  now: number,
): number {
  return failures.filter(
    (failure) => failure.clientHash === clientHash && failure.at <= now && now - failure.at < FAMILY_GUESS_WINDOW_MS,
  ).length;
}

export type FamilyGuess = { ok: true } | { ok: false; status: 401 | 429; error: string };

export function assessFamilyGuess(input: {
  token: string;
  recentFailures: number;
  matches: boolean;
}): FamilyGuess {
  if (input.recentFailures >= FAMILY_GUESS_LIMIT) {
    return { ok: false, status: 429, error: apiErrors.familyLinkLimited };
  }
  if (!input.matches) return { ok: false, status: 401, error: apiErrors.familyLinkDenied };
  return { ok: true };
}
