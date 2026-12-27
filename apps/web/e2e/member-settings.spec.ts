import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { ADMIN_EMAIL } from "./fake-accounts.ts";
import { MEMBER } from "./fake-data.ts";
import { avatar, expect, live, tab, test } from "./member.ts";
import { changeCity, SETTINGS_PAGES, settingsAddress, settingsList, settingsRow } from "./settings.ts";
import { hold } from "./still.ts";
import { heading } from "./taps.ts";

// Settings in the real build: every setting found from the avatar, one address each, and nothing typed is lost by leaving.

const PROFILE = settingsAddress("profile");
const city = (page: Page) => page.getByLabel(copy.profile.city);
const save = (page: Page) => page.getByRole("button", { name: copy.profile.save, exact: true });
const question = (page: Page) => page.getByRole("dialog", { name: copy.profile.unsaved.title });
const answer = (page: Page, words: string) => question(page).getByRole("button", { name: words, exact: true }).click();
const at = (page: Page, path: string) => expect(page).toHaveURL((url) => url.pathname === path);
const isPhone = (page: Page) => page.viewportSize()!.width < 768;

/** The changes the browser sends to the member's profile. */
function changesSent(page: Page): unknown[] {
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && new URL(request.url()).pathname === "/rest/v1/profiles") sent.push(request.postDataJSON());
  });
  return sent;
}

/** To the profile form as a member gets there, so there is something to go back to. */
async function openProfile(page: Page) {
  await page.goto(MEMBER_PATHS.me);
  await live(page);
  await avatar(page).click();
  await settingsRow(page, copy.settings.profile).click();
  await at(page, PROFILE);
  await expect(heading(page, copy.settings.profile)).toBeVisible();
  await expect(page.locator("[data-loading-screen]")).toHaveCount(0);
}

test("every setting is found from the avatar, and Settings is no tab", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.feed);
  await live(page);
  const tabs = page.getByRole("navigation", { name: copy.nav.tabsLabel }).getByRole("link").locator("visible=true");
  await expect(tabs).toHaveText([copy.nav.feed, copy.nav.batch, copy.nav.me]);
  const { width, height } = (await avatar(page).boundingBox())!;
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(48);
  await avatar(page).click();
  await at(page, MEMBER_PATHS.settings);

  for (const { id, title, holds } of SETTINGS_PAGES) {
    await settingsRow(page, title).click();
    await at(page, settingsAddress(id));
    await expect(heading(page, title)).toBeVisible();
    await expect(holds(page)).toBeVisible();
    await expect(avatar(page)).toHaveAttribute("aria-current", "page");
    await expect(tabs.and(page.locator("[aria-current]"))).toHaveCount(0);
    if (isPhone(page)) {
      await expect(settingsList(page)).toBeHidden();
      await page.getByRole("link", { name: copy.settings.back }).click();
      await at(page, MEMBER_PATHS.settings);
      await expect(heading(page, copy.nav.settings)).toBeVisible();
    } else {
      await expect(settingsRow(page, title)).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("link", { name: copy.settings.back })).toBeHidden();
    }
  }
});

test("a phone has the list alone at first, and a wider screen has the profile beside it", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.settings);
  await expect(settingsRow(page, copy.settings.account)).toBeVisible();
  await expect(city(page)).toBeVisible({ visible: !isPhone(page) });
});

test("Back goes from a section to the list, and from the list to where the member was", async ({ memberPage: page }) => {
  await openProfile(page);
  await page.goBack();
  await at(page, MEMBER_PATHS.settings);
  await expect(heading(page, copy.nav.settings)).toBeVisible();
  await expect(settingsRow(page, copy.settings.profile)).toBeVisible();
  await page.goBack();
  await at(page, MEMBER_PATHS.me);
  await expect(heading(page, copy.profile.meTitle)).toBeVisible();
});

test("an address that is no section is a real not-found answer", async ({ memberPage: page }) => {
  for (const id of ["nothing", "review", "directory", "admin"]) expect((await page.request.get(`${MEMBER_PATHS.settings}/${id}`)).status(), id).toBe(404);
  for (const { id } of SETTINGS_PAGES) expect((await page.request.get(settingsAddress(id))).status(), id).toBe(200);
});

test("a member who is not an admin has no Review in the list", async ({ memberPage: page }) => {
  await page.goto(MEMBER_PATHS.settings);
  await expect(settingsRow(page, copy.nav.directory)).toBeVisible();
  await expect(settingsRow(page, copy.nav.review)).toHaveCount(0);
});

test.describe("an admin", () => {
  test.use({ signedInAs: ADMIN_EMAIL });
  test("goes from the list to Review", async ({ memberPage: page }) => {
    await page.goto(MEMBER_PATHS.settings);
    await settingsRow(page, copy.nav.review).click();
    await at(page, MEMBER_PATHS.review);
  });
});

test("Save comes with a change, sends it once, and Back is then one press again", async ({ memberPage: page }) => {
  const sent = changesSent(page);
  await openProfile(page);
  await expect(page.getByText(copy.profile.locked(MEMBER.school_number))).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await city(page).press("Enter");
  const typed = await changeCity(page);
  await expect(save(page)).toBeInViewport({ ratio: 1 });
  await city(page).fill(MEMBER.city!);
  await expect(save(page)).toHaveCount(0);
  expect(sent).toEqual([]);

  await changeCity(page);
  await save(page).click();
  await expect(page.getByText(copy.profile.updated)).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  expect(sent).toEqual([expect.objectContaining({ city: typed, username: MEMBER.username })]);
  expect(Object.keys(sent[0] as object)).not.toContain("school_number");
  await page.goBack();
  await at(page, MEMBER_PATHS.settings);
  await expect(question(page)).toHaveCount(0);
});

test("Marathi and emoji are sent whole, and what cannot be seen is not sent", async ({ memberPage: page }) => {
  const sent = changesSent(page);
  await openProfile(page);
  await changeCity(page);
  // The joiner within the second word shapes its letter, and the one within the emoji joins two into one.
  const shown = "सातारा, दुसऱ्या र्\u200Dहास \u{1F469}\u{1F3FD}\u200D\u{1F680}";
  await city(page).fill(`\u200B${shown}\u202E `);
  await save(page).click();
  await expect(save(page)).toBeHidden();
  expect(sent).toEqual([expect.objectContaining({ city: shown })]);
});

test("something typed before the page's script has come is not missed: Save is there as soon as it can work", async ({ memberPage: page }) => {
  const letGo = await hold(page, "**/*.js");
  await page.goto(PROFILE, { waitUntil: "commit" });
  await city(page).fill("Pune");
  await expect(save(page)).toHaveCount(0);
  letGo();
  await expect(save(page)).toBeVisible();
  await expect(city(page)).toHaveValue("Pune");
});

test("the box being typed in is never under the bar with Save, and the page keeps its place while the question is asked", async ({ memberPage: page }) => {
  await openProfile(page);
  await city(page).scrollIntoViewIfNeeded();
  await city(page).focus();
  await page.keyboard.type("x");
  await expect(save(page)).toBeVisible();
  // Clear of the whole bar: what is drawn at the box's own lower edge is the box.
  await expect
    .poll(() => city(page).evaluate((box) => {
      const { left, bottom } = box.getBoundingClientRect();
      return document.elementFromPoint(left + 20, bottom - 2) === box;
    }))
    .toBe(true);
  const place = () => city(page).evaluate((box) => Math.round(box.getBoundingClientRect().top));
  const before = await place();
  await page.goBack();
  await expect(question(page)).toBeVisible();
  expect(await place()).toBe(before);
  await answer(page, copy.profile.unsaved.stay);
  await expect(question(page)).toHaveCount(0);
  expect(await place()).toBe(before);
});

test("a link asks first when there is something unsaved: staying keeps it, leaving goes where the link led", async ({ memberPage: page }) => {
  const sent = changesSent(page);
  await openProfile(page);
  const typed = await changeCity(page);
  await tab(page, copy.nav.feed).click();
  await answer(page, copy.profile.unsaved.stay);
  await expect(question(page)).toHaveCount(0);
  await at(page, PROFILE);
  await expect(city(page)).toHaveValue(typed);

  await tab(page, copy.nav.feed).click();
  await answer(page, copy.profile.unsaved.leave);
  await at(page, MEMBER_PATHS.feed);
  await expect(heading(page, copy.nav.feed)).toBeVisible();
  expect(sent).toEqual([]);
  // What was not saved is gone, and so is the question: Back is Back again.
  await page.goBack();
  await at(page, PROFILE);
  await expect(city(page)).toHaveValue(MEMBER.city!);
  await page.goBack();
  await at(page, MEMBER_PATHS.settings);
  await expect(question(page)).toHaveCount(0);
});

test("Back asks first too, every time, and leaving is then one step back", async ({ memberPage: page }) => {
  await openProfile(page);
  const typed = await changeCity(page);
  for (let time = 1; time <= 2; time += 1) {
    await page.goBack();
    await answer(page, copy.profile.unsaved.stay);
    await expect(question(page)).toHaveCount(0);
    await at(page, PROFILE);
    await expect(city(page)).toHaveValue(typed);
  }
  await page.goBack();
  await answer(page, copy.profile.unsaved.leave);
  await at(page, MEMBER_PATHS.settings);
  await expect(heading(page, copy.nav.settings)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
});

test("the browser itself asks before the page is reloaded with something unsaved, and only then", async ({ memberPage: page }) => {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await openProfile(page);
  await page.reload();
  expect(asked).toEqual([]);
  await changeCity(page);
  await page.reload();
  expect(asked).toEqual(["beforeunload"]);
});

test("a change typed on a wide screen stays in sight when the screen becomes narrow", async ({ memberPage: page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await page.goto(MEMBER_PATHS.settings);
  const typed = await changeCity(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(city(page)).toHaveValue(typed);
  await expect(city(page)).toBeVisible();
  await expect(save(page)).toBeVisible();
});
