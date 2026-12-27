import type { Page, Response } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { LANDING_FOLDER } from "../lib/landing-photos.ts";
import { loadBudget } from "../lib/performance-budget.ts";
import { FIRST_VIEWS, signInIsInFirstView } from "./first-view.ts";
import { accessibilityScore } from "./lighthouse.ts";
import { SCHEMES } from "./schemes.ts";
import { expect, test } from "./policy-reports.ts";

// Browser tests on the signed-out pages, served from the real build by vite.e2e.config.ts with Turnstile's test keys
// and no database. They measure what a browser really fetched and run Lighthouse's accessibility audit, against the
// limits in performance-budget.json (the same file lib/landing-bundle.test.ts and the other budget checks read).

const budget = loadBudget();

// Home's last line and its footer: the most room between them, and the screen height from which all of home fits with some to spare.
const LINE_TO_FOOTER_MAX = 40;
const ROOMY = 768;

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

for (const view of FIRST_VIEWS) {
  test.describe(`home at ${view.width}×${view.height}`, () => {
    test("shows the whole sign-in button without scrolling, and fits the width", async ({ page }) => {
      await signInIsInFirstView(page, view);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(view.width);
    });

    test("ends at the bottom of the screen, with the spare room between the button and the line under it", async ({ page }) => {
      const last = (await signInIsInFirstView(page, view)).at(-1)!;
      const button = (await last.boundingBox())!;
      const line = (await page.getByText(copy.home.line).boundingBox())!;
      const footer = (await page.getByRole("contentinfo").boundingBox())!;
      const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      // To the bottom of the screen, or of the page where the screen is too short for all of it.
      expect(footer.y + footer.height).toBeCloseTo(pageHeight, 0);
      expect(line.y).toBeGreaterThan(button.y + button.height);
      // The line stays with the footer: the spare room is never between those two.
      expect(footer.y - (line.y + line.height)).toBeLessThanOrEqual(LINE_TO_FOOTER_MAX);
      if (view.height >= ROOMY) {
        expect(pageHeight, "scrolls").toBe(view.height);
        expect(line.y - (button.y + button.height)).toBeGreaterThan(footer.y - (line.y + line.height));
      }
    });

    test("breaks the title in two, before the school number", async ({ page }) => {
      await page.setViewportSize(view);
      await page.goto("/");
      await page.evaluate("document.fonts.ready");
      const lines = await page.getByRole("heading", { level: 1 }).evaluate((title) => {
        const words = title.firstChild as Text;
        const tops = [...words.data.matchAll(/\S+/g)].map(({ 0: word, index }) => {
          const range = document.createRange();
          range.setStart(words, index);
          range.setEnd(words, index + word.length);
          return { word, top: Math.round(range.getBoundingClientRect().top) };
        });
        return [...new Set(tops.map(({ top }) => top))].map((line) => tops.filter(({ top }) => top === line).map(({ word }) => word).join(" "));
      });
      expect(lines).toEqual(["You still remember", "your school number…"]);
    });

    test(`has the fort drawing ${view.beside ? "to the right of" : "above"} the title, with the fort, flag and sun whole`, async ({ page }) => {
      await page.setViewportSize(view);
      await page.goto("/");
      const art = page.getByRole("img", { name: copy.home.art.title });
      const picture = (await art.boundingBox())!;
      const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      if (view.beside) expect(picture.x).toBeGreaterThanOrEqual(title.x + title.width);
      else expect(picture.y + picture.height).toBeLessThanOrEqual(title.y);
      // The drawing is cropped to the room it has. The crop may take sky and hill, never these.
      const outside = await art.evaluate((svg) => {
        const frame = svg.getBoundingClientRect();
        return [...svg.querySelectorAll("circle, g, rect.fill-text, path.fill-flag")].filter((shape) => {
          const box = shape.getBoundingClientRect();
          return box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom;
        }).length;
      });
      expect(outside, "shapes cut by the crop").toBe(0);
    });
  });
}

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
