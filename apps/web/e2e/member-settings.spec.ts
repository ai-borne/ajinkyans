import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { NOTIFICATION_CHOICES_PATH } from "../lib/notification-choices-request.ts";
import { MEMBER } from "./fake-data.ts";
import { avatar, expect, live, tab, test } from "./member.ts";
import { at, changeCity, changesSent, city, openProfileFromMe as openProfile, save, SETTINGS_PAGES, settingsAddress, settingsList, settingsRow } from "./settings.ts";
import { heading } from "./taps.ts";

// Settings in the real build: every setting found from the avatar, one address each, and nothing typed is lost by leaving.

const PROFILE = settingsAddress("profile");
const question = (page: Page) => page.getByRole("dialog", { name: copy.profile.unsaved.title });
const answer = (page: Page, words: string) => question(page).getByRole("button", { name: words, exact: true }).click();
const isPhone = (page: Page) => page.viewportSize()!.width < 768;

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

test("tag emails are switched off with a tap and on again from the keyboard, each time by the server, and the whole row is the switch", async ({ memberPage: page }) => {
  const saved: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && new URL(request.url()).pathname === NOTIFICATION_CHOICES_PATH) saved.push(request.postDataJSON());
  });
  // Straight to its own address, as the link in the email goes.
  await page.goto(settingsAddress("emails"));
  const emails = (checked: boolean) => page.getByRole("switch", { name: copy.settings.emails.tag, checked, disabled: false });
  await expect(emails(true)).toBeVisible();
  const row = page.getByText(copy.settings.emails.tag, { exact: true });
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(emails(false)).toBeVisible();
  await emails(false).focus();
  await page.keyboard.press("Space");
  await expect(emails(true)).toBeVisible();
  expect(saved).toEqual([{ tagEmail: false }, { tagEmail: true }]);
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

test("a change typed on a wide screen stays in sight when the screen becomes narrow", async ({ memberPage: page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await page.goto(MEMBER_PATHS.settings);
  const typed = await changeCity(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(city(page)).toHaveValue(typed);
  await expect(city(page)).toBeVisible();
  await expect(save(page)).toBeVisible();
});
