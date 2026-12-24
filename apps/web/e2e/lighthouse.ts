import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import type { Scheme } from "./schemes.ts";

const SCORE_SCALE = 100;

// Chromium reads its own light/dark setting from this switch (0 is dark, 1 is light: Blink's enum lists dark first),
// so a page measured with it draws exactly what a phone set to that mode would. e2e/theme.spec.ts proves each value.
const PREFERRED_SCHEME = { dark: 0, light: 1 } as const;
export const launchArgs = (scheme: Scheme, extra: string[] = []): string[] => [...extra, `--blink-settings=preferredColorScheme=${PREFERRED_SCHEME[scheme]}`];

// Lighthouse's accessibility score (0 to 100) for a page, measured in Playwright's own Chromium set to light or dark.
export async function accessibilityScore(url: string, scheme: Scheme): Promise<number> {
  const port = Number(new URL(E2E_ADDRESSES.lighthouse).port);
  const browser = await chromium.launch({ args: launchArgs(scheme, [`--remote-debugging-port=${port}`]) });
  try {
    const result = await lighthouse(url, { port, output: "json", logLevel: "error", onlyCategories: ["accessibility"] });
    const score = result?.lhr.categories.accessibility?.score;
    if (typeof score !== "number") throw new Error(`Lighthouse gave no accessibility score for ${url}`);
    return Math.round(score * SCORE_SCALE);
  } finally {
    await browser.close();
  }
}
