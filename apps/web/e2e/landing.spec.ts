import type { Page, Response } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { LANDING_FOLDER } from "../lib/landing-photos.ts";
import { loadBudget } from "../lib/performance-budget.ts";
import { accessibilityScore } from "./lighthouse.ts";
import { SCHEMES } from "./schemes.ts";
import { expect, test } from "./policy-reports.ts";

// Browser tests on the signed-out pages, served from the real build by vite.e2e.config.ts with Turnstile's test keys
// and no database. They measure what a browser really fetched and run Lighthouse's accessibility audit, against the
// limits in performance-budget.json (the same file lib/landing-bundle.test.ts and the other budget checks read).

const budget = loadBudget();

const pages = [
  { name: "landing page", path: "/", heading: copy.home.title },
  { name: "login page", path: "/login", heading: copy.login.title },
] as const;

type Fetched = { scriptBytes: number; fontBytes: number; landingImageBytes: number };

// The bytes a visitor's browser fetched from this site (decoded, so a smaller download does not hide a bigger bundle).
async function fetchedFromSite(page: Page, baseURL: string | undefined, path: string): Promise<Fetched> {
  const origin = new URL(baseURL ?? "").origin;
  const responses: Response[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(origin) && response.ok()) responses.push(response);
  });
  await page.goto(path, { waitUntil: "networkidle" });
  await page.evaluate("document.fonts.ready");
  const total: Fetched = { scriptBytes: 0, fontBytes: 0, landingImageBytes: 0 };
  for (const response of responses) {
    const { pathname } = new URL(response.url());
    if (pathname.endsWith(".js")) total.scriptBytes += (await response.body()).length;
    else if (pathname.endsWith(".woff2")) total.fontBytes += (await response.body()).length;
    else if (pathname.startsWith(`/${LANDING_FOLDER}/`)) total.landingImageBytes += (await response.body()).length;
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

// The landing page's own pictures: Phase 0's fort drawing, inlined so it takes the theme's colours, and any photograph
// from public/landing/. With no database in these tests there is no answer from public_counts(), so no counts line.
test.describe("landing page pictures and counts", () => {
  test("shows the fort illustration in both looks and no counts line without a database", async ({ page }) => {
    for (const scheme of SCHEMES) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await expect(page.getByRole("img", { name: copy.home.art.title })).toBeVisible();
      await expect(page.locator("[data-landing-counts]")).toHaveCount(0);
    }
  });

  test("keeps its pictures within the landing image budget", async ({ page, baseURL }) => {
    const fetched = await fetchedFromSite(page, baseURL, "/");
    const inline = await page
      .getByRole("img", { name: copy.home.art.title })
      .evaluate((art) => new TextEncoder().encode(art.outerHTML).length);
    expect(inline, "inline illustration bytes").toBeGreaterThan(0);
    expect(inline + fetched.landingImageBytes).toBeLessThanOrEqual(budget.landingImageBytes);
  });
});

// The page runs edge to edge so the app shell can pad itself for the notch and the home indicator, zoom stays free,
// and the phone's own bar takes the page colour of each theme (the values are checked against the tokens in
// lib/metadata.test.ts).
for (const { name, path } of pages) {
  test(`${name} covers the whole screen and colours the phone's bar for each theme`, async ({ page }) => {
    await page.goto(path);
    const viewport = (await page.locator('meta[name="viewport"]').getAttribute("content")) ?? "";
    expect(viewport).toContain("viewport-fit=cover");
    expect(viewport).toContain("width=device-width");
    expect(viewport).not.toMatch(/user-scalable=no|maximum-scale/);
    const media = await page.locator('meta[name="theme-color"]').evaluateAll((tags) => tags.map((tag) => tag.getAttribute("media")));
    expect(media).toEqual(["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"]);
  });
}
