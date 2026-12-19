import { expect, test, type Page, type Response } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { loadBudget } from "../lib/performance-budget.ts";
import { accessibilityScore } from "./lighthouse.ts";
import { SCHEMES } from "./schemes.ts";

// Browser tests on the signed-out pages, served from the real build by vite.e2e.config.ts with Turnstile's test keys
// and no database. They measure what a browser really fetched and run Lighthouse's accessibility audit, against the
// limits in performance-budget.json (the same file lib/landing-bundle.test.ts and the other budget checks read).

const budget = loadBudget();

const pages = [
  { name: "landing page", path: "/", heading: copy.home.title },
  { name: "login page", path: "/login", heading: copy.login.title },
] as const;

type Fetched = { scriptBytes: number; fontBytes: number };

// The bytes a visitor's browser fetched from this site (decoded, so a smaller download does not hide a bigger bundle).
async function fetchedFromSite(page: Page, baseURL: string | undefined, path: string): Promise<Fetched> {
  const origin = new URL(baseURL ?? "").origin;
  const responses: Response[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(origin) && response.ok()) responses.push(response);
  });
  await page.goto(path, { waitUntil: "networkidle" });
  await page.evaluate("document.fonts.ready");
  const total: Fetched = { scriptBytes: 0, fontBytes: 0 };
  for (const response of responses) {
    const { pathname } = new URL(response.url());
    if (pathname.endsWith(".js")) total.scriptBytes += (await response.body()).length;
    else if (pathname.endsWith(".woff2")) total.fontBytes += (await response.body()).length;
  }
  return total;
}

for (const { name, path, heading } of pages) {
  test.describe(name, () => {
    test("opens and shows its heading from the copy file", async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    });

    test("loads within the script and font budget", async ({ page, baseURL }) => {
      const fetched = await fetchedFromSite(page, baseURL, path);
      expect(fetched.scriptBytes, "script bytes fetched").toBeGreaterThan(0);
      expect(fetched.scriptBytes).toBeLessThanOrEqual(budget.landingScriptBytes);
      expect(fetched.fontBytes, "font bytes fetched").toBeGreaterThan(0);
      expect(fetched.fontBytes).toBeLessThanOrEqual(budget.fontBytes);
    });

    // Both looks, measured on the real page by Lighthouse in a browser whose own setting is light or dark.
    for (const scheme of SCHEMES) {
      test(`scores at least the budget's accessibility score in Lighthouse in ${scheme} mode`, async ({ baseURL }) => {
        const score = await accessibilityScore(new URL(path, baseURL).href, scheme);
        expect(score).toBeGreaterThanOrEqual(budget.minAccessibilityScore);
      });
    }
  });
}
