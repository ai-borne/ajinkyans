import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { accessibilityProblems } from "./axe.ts";
import { doubleTheLetters, lookAt, measure } from "./look.ts";
import { expect, test } from "./member.ts";
import { SCHEMES } from "./schemes.ts";
import type { Screen } from "./screen-parts.ts";
import { SCREENS } from "./screens.ts";
import { settingsAddress } from "./settings.ts";

// Every screen in the real build, signed in as a made-up member of a made-up database (e2e/fake-backend.ts), in Chromium and
// WebKit at every size in e2e/member-projects.ts. Each also fails on anything the content policy would stop
// (policy-reports.ts), on a server error and on a request that leaves this computer (member.ts).

const SMALLEST = 360;
// All that is left of a 1,280 pixel laptop at 400%.
const MAGNIFIED = 320;

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    if (screen.as !== undefined) test.use({ signedInAs: screen.as });

    const open = async ({ page, picture, baseURL }: Parameters<Screen["ready"]>[0] & { baseURL: string }) => {
      await screen.before?.(page.context(), baseURL);
      expect((await page.goto(screen.path))?.status()).toBe(screen.status ?? 200);
      await screen.ready({ page, picture });
    };

    for (const scheme of SCHEMES) {
      test.describe(`in ${scheme} mode`, () => {
        test.use({ colorScheme: scheme });

        test("opens in the shared look, with no accessibility problem", async ({ memberPage: page, picture, baseURL }) => {
          await open({ page, picture, baseURL: baseURL! });
          const { width } = page.viewportSize()!;
          const look = lookAt(width, scheme);
          const seen = await measure(page);
          expect(seen.controls.filter((control) => control.width < look.touch || control.height < look.touch), "controls too small for a finger").toEqual([]);
          expect(seen.clashes).toEqual([]);
          expect(seen.sideways, "sideways scrolling").toBeLessThanOrEqual(0);
          expect(seen.widestLine, "the longest line of words").toBeLessThanOrEqual(look.reading);
          expect(new Set(seen.dividers), "the one soft divider").toEqual(new Set(seen.dividers.length > 0 ? [look.divider] : []));
          expect(new Set(seen.leftEdges).size, "the header, the page and the footer line up").toBeLessThanOrEqual(1);
          for (const edge of seen.leftEdges) expect(edge, "the side margin").toBeGreaterThanOrEqual(look.margin);
          for (const title of seen.titles) expect(title, "the page's title").toBe(screen.path === "/" ? look.frontTitle : look.title);
          expect(await accessibilityProblems(page)).toEqual([]);
        });
      });
    }

    // Colours change no measure, so once is enough.
    test("still fits, with nothing on top of anything else, with letters twice the size", async ({ memberPage: page, picture, baseURL }) => {
      await open({ page, picture, baseURL: baseURL! });
      const { width, height } = page.viewportSize()!;
      if (width === SMALLEST) {
        await page.setViewportSize({ width: MAGNIFIED, height });
        expect((await measure(page)).sideways, "sideways scrolling on a laptop magnified four times").toBeLessThanOrEqual(0);
        await page.setViewportSize({ width, height });
      }
      await doubleTheLetters(page);
      const seen = await measure(page);
      expect(seen.clashes).toEqual([]);
      expect(seen.sideways, "sideways scrolling").toBeLessThanOrEqual(0);
      expect(seen.pastHeaderMargin, "the header keeps to its side margin").toBe(0);
    });
  });
}

for (const scheme of SCHEMES) {
  test.describe(`in ${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test("sign-out goes to the home page and closes the member screens", async ({ memberPage: page }) => {
      await page.goto(settingsAddress("account"));
      await page.getByRole("button", { name: copy.signOut }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await expect(page.getByRole("heading", { level: 1, name: copy.home.title, exact: true })).toBeVisible();
      expect(await accessibilityProblems(page)).toEqual([]);
      await page.goto(MEMBER_PATHS.feed);
      await expect(page).toHaveURL((url) => url.pathname === "/login");
    });
  });
}
