import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { APPLE_EMAIL, WAITING_EMAIL } from "./fake-accounts.ts";
import { expect, live, test } from "./member.ts";
import { at, settingsAddress } from "./settings.ts";
import { PROVIDER_WORDS, standInForBotCheck, standInForProvider } from "./stand-ins.ts";

// Signing in with Apple and connecting it in Settings, in the real build. Switching it off is in member-apple-off.spec.ts. Apple's
// own pages are stood in for: what Apple itself does is checked by hand on the live site.

const ACCOUNT = settingsAddress("account");
const words = copy.settings;
const connectApple = (page: Page) => page.getByRole("button", { name: words.signIns.connect.apple });

test("Continue with Apple goes through the bot check to Apple, and comes back signed in", async ({ memberPage: page, context, baseURL }) => {
  await context.clearCookies();
  await standInForBotCheck(page);
  await standInForProvider(page, context, baseURL!, "apple");
  await page.goto("/login");
  await live(page);
  await page.getByRole("button", { name: copy.login.continue.apple }).click();
  await page.getByRole("link", { name: PROVIDER_WORDS.apple }).click();
  await at(page, MEMBER_PATHS.feed);
});

test("a member connects Apple in Settings, and is told so", async ({ memberPage: page, context, baseURL }) => {
  await standInForProvider(page, context, baseURL!, "apple");
  await page.goto(ACCOUNT);
  await live(page);
  await connectApple(page).click();
  await page.getByRole("link", { name: PROVIDER_WORDS.apple }).click();
  await at(page, ACCOUNT);
  await expect(page.getByText(words.signIns.back.connected)).toBeVisible();
});

test("a member who comes back as somebody else is signed out, and not turned into them", async ({ memberPage: page, context, baseURL }) => {
  await standInForProvider(page, context, baseURL!, "apple", { code: WAITING_EMAIL });
  await page.goto(ACCOUNT);
  await live(page);
  await connectApple(page).click();
  await page.getByRole("link", { name: PROVIDER_WORDS.apple }).click();
  await at(page, "/login");
  await page.goto(MEMBER_PATHS.feed);
  await at(page, "/login");
});

test("a return nobody here started signs nobody in, in a browser that left from nowhere", async ({ memberPage: page, context }) => {
  await context.clearCookies();
  for (const path of ["/auth/callback", "/auth/connected", "/auth/apple/callback"]) {
    await page.goto(`${path}?code=${APPLE_EMAIL}&state=made-up`);
    await at(page, "/login");
  }
  await page.goto(MEMBER_PATHS.feed);
  await at(page, "/login");
});
