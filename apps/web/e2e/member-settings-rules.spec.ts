import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { ADMIN_EMAIL } from "./fake-accounts.ts";
import { expect, test } from "./member.ts";
import { at, changeCity, changesSent, city, openProfileFromMe as openProfile, save, SETTINGS_PAGES, settingsAddress, settingsRow } from "./settings.ts";
import { hold } from "./still.ts";

// Who finds what in Settings, and what is sent when it is saved. How its screens behave is in member-settings.spec.ts.

const PROFILE = settingsAddress("profile");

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
