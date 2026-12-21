import { readFileSync } from "node:fs";
import { join } from "node:path";

// The speed budget lives in performance-budget.json, once. Every check that enforces a limit reads it through here
// (the landing bundle, font and thumbnail tests, and the browser tests), so raising a limit is one visible edit to one file.
//
//   landingScriptBytes    script the signed-out landing page may load, uncompressed
//   landingImageBytes     the landing page's pictures: the inline fort illustration plus any file from public/landing/
//   tileImageBytes        one archive tile image (the thumbnail copy)
//   fontBytes             all self-hosted font files together
//   minAccessibilityScore lowest Lighthouse accessibility score, 0 to 100
export const BUDGET_KEYS = ["landingScriptBytes", "landingImageBytes", "tileImageBytes", "fontBytes", "minAccessibilityScore"] as const;

export type Budget = Record<(typeof BUDGET_KEYS)[number], number>;

const BUDGET_FILE = join(import.meta.dirname, "../performance-budget.json");
const MAX_SCORE = 100;

export function parseBudget(text: string): Budget {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("The performance budget is not valid JSON.");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("The performance budget must be a JSON object of limits.");
  }
  const found = data as Record<string, unknown>;
  const unknown = Object.keys(found).filter((key) => !(BUDGET_KEYS as readonly string[]).includes(key));
  if (unknown.length > 0) throw new Error(`The performance budget has limits nothing reads: ${unknown.join(", ")}.`);
  for (const key of BUDGET_KEYS) {
    const value = found[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new Error(`The performance budget needs ${key} to be a positive whole number, not ${JSON.stringify(value)}.`);
    }
  }
  if ((found.minAccessibilityScore as number) > MAX_SCORE) {
    throw new Error(`The performance budget needs minAccessibilityScore to be at most ${MAX_SCORE}.`);
  }
  return found as Budget;
}

export const loadBudget = (): Budget => parseBudget(readFileSync(BUDGET_FILE, "utf8"));
