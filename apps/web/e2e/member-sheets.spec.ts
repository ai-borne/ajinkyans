import type { Locator, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { doubleTheLetters, measure, settled } from "./look.ts";
import { expect, live, tab, test, tiles } from "./member.ts";
import { SCREENS } from "./screens.ts";

// How the sheets behave under a finger, at every size in e2e/member-projects.ts. How each one looks at rest is in
// e2e/member-screens.spec.ts, and both open them through the one list in e2e/screens.ts.

// As short as a phone's screen is with its keyboard up, so the Add sheet has to scroll at every width.
const SHORT = 560;
// Where the phone layout ends: the "md" step in the components.
const PHONE_BELOW = 768;
// Most iPhones. On a narrower phone "Show photographs" takes two lines in its half, and both buttons grow to match.
const ONE_LINE_FROM = 390;

async function openSheet(page: Page, name: string, title: string, picture: Buffer): Promise<Locator> {
  const screen = SCREENS.find((one) => one.name === name)!;
  await page.goto(screen.path);
  await screen.ready({ page, picture });
  return page.getByRole("dialog", { name: title, exact: true });
}

const box = async (element: Locator) => (await element.boundingBox())!;

/** Escape twice before the page can answer the first, as a slow phone or a quick hand has it. */
const escapeTwice = (page: Page) =>
  page.evaluate(() => {
    for (let press = 0; press < 2; press += 1) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });

test.describe("closing twice at once", () => {
  test("closes a photograph's details and the photograph under them", async ({ memberPage: page }) => {
    await page.goto(MEMBER_PATHS.feed);
    await live(page);
    await tiles(page).first().click();
    await page.getByRole("button", { name: copy.photo.details }).click();
    await expect(page.getByRole("dialog", { name: copy.photo.details })).toBeVisible();
    await escapeTwice(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${MEMBER_PATHS.feed}$`));
  });

  test("closes a sheet and goes no further: the member stays on the screen it was opened from", async ({ memberPage: page }) => {
    await page.goto(MEMBER_PATHS.me);
    await live(page);
    await tab(page, copy.nav.feed).click();
    await expect(page).toHaveURL(new RegExp(`${MEMBER_PATHS.feed}$`));
    await page.getByRole("button", { name: copy.archive.filter, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: copy.archive.filtersTitle });
    await expect(sheet).toBeVisible();
    await escapeTwice(page);
    await expect(sheet).toHaveCount(0);
    // Long enough for a second step back to have shown itself: the tab still says where the member is.
    await expect(tab(page, copy.nav.feed)).toHaveAttribute("aria-current", "page");
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
    await expect(page).toHaveURL(new RegExp(`${MEMBER_PATHS.feed}$`));
  });
});

test.describe("Add sheet", () => {
  test("keeps its title and close button in view while its content scrolls", async ({ memberPage: page, picture }) => {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: SHORT });
    const sheet = await openSheet(page, "upload sheet", copy.upload.title, picture);
    const title = sheet.getByRole("heading", { name: copy.upload.title });
    const close = sheet.getByRole("button", { name: copy.nav.closeSheet });
    const first = sheet.getByText(copy.upload.lede);
    const last = sheet.getByLabel(copy.upload.tags);

    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport();
    await expect(last).not.toBeInViewport();
    await settled(page);
    const before = [await box(title), await box(close)];

    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(first).not.toBeInViewport();
    for (const kept of [title, close]) await expect(kept).toBeInViewport({ ratio: 1 });
    expect([await box(title), await box(close)], "the title row has not moved").toEqual(before);
    expect((await measure(page)).clashes, "nothing shows through the title row").toEqual([]);

    await close.click();
    await expect(sheet).toBeHidden();
  });

  test("turns the arrow of a line that opens more fields, and turns it back", async ({ memberPage: page, picture }) => {
    const sheet = await openSheet(page, "upload sheet", copy.upload.title, picture);
    for (const words of [copy.upload.details, copy.upload.people]) {
      const line = sheet.locator("summary", { hasText: words });
      const arrow = line.locator("svg");
      // Opening the sheet through the list opened both lines.
      await expect(arrow).toHaveCSS("rotate", "180deg");
      await line.click();
      await expect(arrow).toHaveCSS("rotate", "none");
    }
  });
});

test.describe("Filter sheet", () => {
  /** Its two buttons, and the fields above them, whose edges are the sheet's margins. */
  async function measured(sheet: Locator) {
    const [clear, show] = await Promise.all(
      [copy.archive.clearFilters, copy.archive.showPhotographs].map((name) => box(sheet.getByRole("button", { name, exact: true }))),
    );
    return { clear: clear!, show: show!, fields: await box(sheet.locator("form")) };
  }

  test("shares a phone's width equally between its two buttons, and leaves them their own size on a wider screen", async ({ memberPage: page, picture }) => {
    const sheet = await openSheet(page, "Filter sheet", copy.archive.filtersTitle, picture);
    await settled(page);
    const { clear, show, fields } = await measured(sheet);
    expect(clear.y, "on one row").toBe(show.y);
    expect(show.x + show.width, "up to the right margin").toBeCloseTo(fields.x + fields.width, 0);
    if (page.viewportSize()!.width < PHONE_BELOW) {
      expect(clear.width, "equal halves").toBeCloseTo(show.width, 0);
      expect(clear.x, "from the left margin").toBeCloseTo(fields.x, 0);
      if (page.viewportSize()!.width >= ONE_LINE_FROM) expect(show.height, "its words on one line").toBe(clear.height);
    } else {
      expect(clear.width + show.width, "no wider than their words need").toBeLessThan(fields.width * 0.75);
    }
  });

  test("gives each button a row of its own when large letters do not fit side by side on a phone", async ({ memberPage: page, picture }) => {
    const sheet = await openSheet(page, "Filter sheet", copy.archive.filtersTitle, picture);
    await doubleTheLetters(page);
    await settled(page);
    const { clear, show, fields } = await measured(sheet);
    if (page.viewportSize()!.width < PHONE_BELOW) {
      expect(show.y, "one under the other").toBeGreaterThanOrEqual(clear.y + clear.height);
      for (const button of [clear, show]) expect(button.width, "the whole width").toBeCloseTo(fields.width, 0);
    }
    for (const button of [clear, show]) expect(button.x + button.width, "inside the margin").toBeLessThanOrEqual(fields.x + fields.width + 1);
  });
});
