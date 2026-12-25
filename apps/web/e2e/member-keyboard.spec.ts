import type { Page } from "@playwright/test";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_LAYOUTS } from "../lib/photo-layout.ts";
import { expect, live, remember, test, tiles } from "./member.ts";
import { settingsAddress } from "./settings.ts";

// For a member who uses a keyboard, or a switch that acts as one: where they are can always be seen.

async function photographsHere(page: Page): Promise<void> {
  await live(page);
  await expect(tiles(page).nth(1).getByRole("img")).toHaveCSS("opacity", "1");
  await page.waitForLoadState("networkidle");
}

for (const layout of PHOTO_LAYOUTS) {
  test(`the photograph the keyboard is on has a ring round it that can be seen, over the picture (${layout})`, async ({ memberPage: page, baseURL }) => {
    await remember(page.context(), baseURL!, layout);
    await page.goto(MEMBER_PATHS.feed);
    await photographsHere(page);
    const photograph = tiles(page).nth(1);
    await photograph.scrollIntoViewIfNeeded();
    const before = await photograph.screenshot();
    await page.keyboard.press("Shift");
    await photograph.focus();
    await expect(photograph).toBeFocused();
    expect((await photograph.screenshot()).equals(before)).toBe(false);
  });
}

for (const [name, path] of [
  ["the Feed, one photograph at a time", MEMBER_PATHS.feed],
  ["the profile", settingsAddress("profile")],
  ["the account's page", settingsAddress("account")],
] as const) {
  test(`nothing the keyboard goes to is left behind the tab bar on ${name}`, async ({ memberPage: page, baseURL }) => {
    await remember(page.context(), baseURL!, "single");
    await page.goto(path);
    await live(page);
    await page.waitForLoadState("networkidle");
    const hidden = await page.evaluate(async () => {
      const bar = [...document.querySelectorAll("nav")].find((nav) => getComputedStyle(nav).position === "fixed" && nav.getClientRects().length > 0);
      // A tablet on its side and a laptop have their tabs in the header.
      const edge = bar ? bar.getBoundingClientRect().top : window.innerHeight;
      // Going to a text box, a browser shows where the typing starts: Safari's engine leaves the empty space under the words out of
      // sight on some computers. So a text box counts by the line in its middle, and everything else by its lower edge.
      const below = (one: HTMLElement) => {
        const { bottom, height } = one.getBoundingClientRect();
        return (one.matches("input[type=text], input:not([type]), textarea") ? bottom - height / 2 : bottom) - edge;
      };
      const frame = () => new Promise(requestAnimationFrame);
      const reachable = [...document.querySelectorAll<HTMLElement>("main :is(a[href], button, input, select, textarea)")].filter((one) => one.getClientRects().length > 0);
      const behind: string[] = [];
      for (const one of reachable) {
        // One taller than the room there is shows its top, which is where it begins.
        if (one.getBoundingClientRect().height >= edge / 2) continue;
        window.scrollTo(0, 0);
        one.focus();
        // Safari goes to it a few frames later.
        for (let frames = 0; frames < 30 && below(one) > 1; frames += 1) await frame();
        if (below(one) > 1) behind.push(`${one.tagName} ${one.getAttribute("aria-label") ?? one.textContent}: ${Math.round(below(one))}px`);
      }
      return behind;
    });
    expect(hidden).toEqual([]);
  });
}
