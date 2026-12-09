import { GLANCE_GUESS_LIMIT, GLANCE_GUESS_WINDOW_MS } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

export function recentGlanceFailures(
  failures: readonly { clientHash: string; at: number }[],
  clientHash: string,
  now: number,
): number {
  return failures.filter(
    (failure) => failure.clientHash === clientHash && failure.at <= now && now - failure.at < GLANCE_GUESS_WINDOW_MS,
  ).length;
}

export type GlanceGuess = { ok: true } | { ok: false; status: 401 | 429; error: string };

export function glanceRedirectNotice(decision: GlanceGuess): "replaced" | "limited" | null {
  if (decision.ok) return null;
  return decision.status === 429 ? "limited" : "replaced";
}

export function assessGlanceGuess(input: {
  token: string;
  recentFailures: number;
  matches: boolean;
}): GlanceGuess {
  if (input.recentFailures >= GLANCE_GUESS_LIMIT) {
    return { ok: false, status: 429, error: apiErrors.glanceLimited };
  }
  if (!input.matches) return { ok: false, status: 401, error: apiErrors.glanceDenied };
  return { ok: true };
}
