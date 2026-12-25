import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { JOINED } from "./fake-data.ts";
import { FIRST_VIEWS, signInIsInFirstView } from "./first-view.ts";
import { expect, test } from "./member.ts";
import { GOOGLE_WORDS, standInForBotCheck, standInForGoogle } from "./stand-ins.ts";

// The first page a visitor meets, in the real build under the enforced policy: what it asks the database, and when it
// asks for the bot check.

/** Opens home and waits until its own script asks for the bot check. From then on the page is live, and a tap counts. */
async function openLive(page: Page) {
  const asked = page.waitForRequest((request) => request.url().startsWith(BOT_CHECK));
  await page.goto("/", { waitUntil: "commit" });
  await asked;
}

const ONE_FRAME_MS = 1000 / 60;

const signIn = (page: Page) => page.locator("[data-home]").getByRole("button");

test("home asks the database each of its two questions at most once, and not again on the next visit", async ({ request }) => {
  const asked = async () => {
    const timing = (await request.get("/")).headers()["server-timing"] ?? "";
    expect(timing, "the header that names each question").toContain("total");
    return ["rpc-public_counts", "rpc-vouching_enabled"].map((name) => timing.split(name).length - 1);
  };
  for (const times of await asked()) expect(times).toBeLessThanOrEqual(1);
  expect(await asked()).toEqual([0, 0]);
});

test("home shows the whole sign-in button without scrolling, with the count above it", async ({ memberPage: page, context }) => {
  await context.clearCookies();
  for (const view of FIRST_VIEWS) {
    // Trial: every check of a real press, without pressing. This server has the sign-in keys, so the button is live.
    await (await signInIsInFirstView(page, view)).click({ trial: true });
    await expect(page.locator("[data-landing-counts]")).toHaveText(copy.home.counts(JOINED.alumni, JOINED.batches));
  }
});

test("home asks for the bot check only after it has painted", async ({ memberPage: page, context }) => {
  await context.clearCookies();
  await standInForBotCheck(page);
  await page.goto("/");
  await expect(page.locator("main iframe")).toBeAttached();
  const { painted, asked } = await page.evaluate((from) => {
    const script = performance.getEntriesByType("resource").find(({ name }) => name.startsWith(from));
    return { painted: performance.getEntriesByName("first-contentful-paint")[0]?.startTime, asked: script?.startTime };
  }, BOT_CHECK);
  expect(painted).toBeGreaterThan(0);
  // The browser notes the time when the drawing reaches the glass, which can be a frame after the page is done with it.
  expect(asked).toBeGreaterThanOrEqual(painted! - ONE_FRAME_MS);
});

test("a sign-in tapped before the bot check has loaded waits for it, then goes to Google and comes back signed in", async ({ memberPage: page, context, baseURL }) => {
  await context.clearCookies();
  let release: () => void = () => undefined;
  await standInForBotCheck(page, new Promise<void>((resolve) => (release = resolve)));
  await standInForGoogle(page, context, baseURL!);

  await openLive(page);
  await signIn(page).click();
  await expect(signIn(page)).toHaveText(copy.login.opening);
  release();
  await page.getByRole("link", { name: GOOGLE_WORDS }).click();
  await expect(page).toHaveURL((url) => url.pathname === MEMBER_PATHS.feed);
});

test("a sign-in whose bot check never arrives says so and can be tapped again", async ({ memberPage: page, context }) => {
  await context.clearCookies();
  // The member fixture already stops every request to the bot check.
  await openLive(page);
  await signIn(page).click();
  await expect(page.locator("[data-home]").getByRole("alert")).toHaveText(copy.login.checkFailed);
  await expect(signIn(page)).toBeEnabled();
});
