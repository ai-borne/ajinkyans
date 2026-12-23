import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { toRgbText } from "../lib/contrast.ts";
import { parseTokens, resolveToken, type Theme } from "../lib/css-tokens.ts";
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "../lib/theme.ts";
import { launchArgs } from "./lighthouse.ts";
import { expect, test } from "./policy-reports.ts";
import { SCHEMES } from "./schemes.ts";

// The theme in a real browser, on the signed-out pages (served from the build, no database). The expected colours are
// read from the tokens in app/globals.css, so a change to a colour there needs no change here.

const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));
const surfaceText = (theme: Theme, role: string) => toRgbText(resolveToken(tokens, `--color-${role}`, theme));
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const rootTheme = (page: Page) => page.evaluate((name) => document.documentElement.getAttribute(name), THEME_ATTRIBUTE);

const paths = ["/", "/login"] as const;

for (const path of paths) {
  test.describe(`${path} theme`, () => {
    for (const scheme of SCHEMES) {
      test.describe(`on a phone set to ${scheme}`, () => {
        test.use({ colorScheme: scheme });

        test("follows the phone when nothing is saved", async ({ page }) => {
          await page.goto(path);
          expect(await rootTheme(page)).toBeNull();
          expect(await pageBackground(page)).toBe(surfaceText(scheme, "surface"));
        });

        test("keeps a saved Dark choice, whatever the phone says", async ({ page }) => {
          await page.addInitScript(([key]) => window.localStorage.setItem(key as string, "dark"), [THEME_STORAGE_KEY]);
          await page.goto(path);
          expect(await rootTheme(page)).toBe("dark");
          expect(await pageBackground(page)).toBe(surfaceText("dark", "surface"));
        });

        test("keeps a saved Light choice, whatever the phone says", async ({ page }) => {
          await page.addInitScript(([key]) => window.localStorage.setItem(key as string, "light"), [THEME_STORAGE_KEY]);
          await page.goto(path);
          expect(await rootTheme(page)).toBe("light");
          expect(await pageBackground(page)).toBe(surfaceText("light", "surface"));
        });
      });
    }

    test("sets the saved choice before the page's first content, so the wrong theme never flashes", async ({ page }) => {
      await page.addInitScript(
        ([key, attribute]) => {
          window.localStorage.setItem(key as string, "dark");
          // Record the theme at the moment the <body> element first exists: nothing has been painted before that.
          new MutationObserver((_, observer) => {
            if (!document.body) return;
            (window as unknown as { themeAtBody: string | null }).themeAtBody = document.documentElement.getAttribute(attribute as string);
            observer.disconnect();
          }).observe(document, { childList: true, subtree: true });
        },
        [THEME_STORAGE_KEY, THEME_ATTRIBUTE],
      );
      await page.goto(path);
      expect(await page.evaluate(() => (window as unknown as { themeAtBody: string | null }).themeAtBody)).toBe("dark");
    });

    test("ignores a junk saved value and follows the phone", async ({ page }) => {
      await page.addInitScript(([key]) => window.localStorage.setItem(key as string, "neon"), [THEME_STORAGE_KEY]);
      await page.goto(path);
      expect(await rootTheme(page)).toBeNull();
    });
  });
}

test("the Lighthouse browser really is in dark mode when asked to be, so the dark score means something", async () => {
  const browser = await chromium.launch({ args: launchArgs("dark") });
  try {
    const page = await browser.newPage({ colorScheme: null });
    expect(await page.evaluate(() => window.matchMedia("(prefers-color-scheme: dark)").matches)).toBe(true);
  } finally {
    await browser.close();
  }
});

test("and in light mode when asked for light", async () => {
  const browser = await chromium.launch({ args: launchArgs("light") });
  try {
    const page = await browser.newPage({ colorScheme: null });
    expect(await page.evaluate(() => window.matchMedia("(prefers-color-scheme: light)").matches)).toBe(true);
  } finally {
    await browser.close();
  }
});
