import type { BrowserContext, Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { POLICY_MODE, policyHeader } from "../lib/content-policy.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { FEED_PHOTOS } from "./fake-data.ts";
import { expect, live, test } from "./member.ts";
import { test as signedOut, watchPolicy } from "./policy-reports.ts";
import { BOT_CHECK_WORDS, PROVIDER_WORDS, standInForBotCheck, standInForProvider } from "./stand-ins.ts";

// The content policy at work, in Chromium and WebKit at every size: what somebody slips into a page does not run, and what
// the app itself needs still does. The tests follow the one setting in lib/content-policy.ts, so undoing it is one line.

const STOPS = POLICY_MODE === "enforced";
const OTHER_SITE = "https://other-site.example";
const MARK = "slippedIn";
const RUN = `window.${MARK} = true`;

const SLIPPED_IN = [
  { name: "an inline script", html: `<script>${RUN}</script>`, report: "script-src-elem inline" },
  { name: "a script with a made-up code", html: `<script nonce="guess">${RUN}</script>`, report: "script-src-elem inline" },
  { name: "an event handler", html: `<img alt="" src="data:," onerror="${RUN}">`, report: "script-src-attr inline" },
  { name: "a script from another site", html: `<script src="${OTHER_SITE}/x.js"></script>`, report: `script-src-elem ${OTHER_SITE}` },
] as const;

/** Opens the login page with something slipped into its HTML, as a hole in the app would let someone do. */
async function openWith(context: BrowserContext, html: string, withPolicy: boolean): Promise<{ page: Page; ran: () => Promise<boolean> }> {
  await context.route(`${OTHER_SITE}/**`, (route) => route.fulfill({ contentType: "text/javascript", body: RUN }));
  const page = await context.newPage();
  await page.route("**/login", async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    if (!withPolicy) delete headers[policyHeader()];
    await route.fulfill({ response, headers, body: (await response.text()).replace("</body>", `${html}</body>`) });
  });
  await page.goto("/login", { waitUntil: "load" });
  await expect(page.getByRole("button", { name: copy.login.continue.google })).toBeVisible();
  return { page, ran: () => page.evaluate((mark) => mark in window, MARK) };
}

for (const { name, html, report } of SLIPPED_IN) {
  signedOut(`${name} slipped into a page ${STOPS ? "does not run" : "is reported"}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    try {
      const reports = await watchPolicy(context);
      const { ran } = await openWith(context, html, true);
      await expect.poll(() => reports.filter((each) => each.includes(report)).length).toBeGreaterThan(0);
      expect(await ran()).toBe(!STOPS);
    } finally {
      await context.close();
    }
  });

  signedOut(`${name} does run where there is no policy, so the test above means something`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    try {
      const { ran } = await openWith(context, html, false);
      await expect.poll(ran).toBe(true);
    } finally {
      await context.close();
    }
  });
}

test("the bot check draws its frame, and Google sign-in goes there and comes back signed in", async ({ memberPage: page, context, baseURL }) => {
  await context.clearCookies();
  await standInForBotCheck(page);
  await standInForProvider(page, context, baseURL!, "google");

  await page.goto("/login");
  await expect(page.frameLocator("main iframe").getByText(BOT_CHECK_WORDS)).toBeAttached();
  await page.getByRole("button", { name: copy.login.continue.google }).click();
  await page.getByRole("link", { name: PROVIDER_WORDS.google }).click();
  await expect(page).toHaveURL((url) => url.pathname === MEMBER_PATHS.feed);
  await expect(page.getByRole("heading", { level: 1, name: copy.nav.feed, exact: true })).toBeVisible();
});

test("a toast shows, with its own styles", async ({ memberPage: page }) => {
  await page.route("**/rest/v1/photo_likes**", (route) => route.abort());
  await page.goto(MEMBER_PATHS.feed);
  // The first one is still waiting for review, so it has no Like.
  const tile = page.locator(`button[data-photo-id="${FEED_PHOTOS[1]!.id}"]`);
  await live(page);
  await tile.click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${copy.likes.like}`) }).click();
  await expect(page.getByText(copy.likes.failed)).toBeVisible();
  // The toasts bring their styles as an inline style element; without them the list would sit in the page's flow.
  await expect(page.locator("[data-sonner-toaster]")).toHaveCSS("position", "fixed");
});
