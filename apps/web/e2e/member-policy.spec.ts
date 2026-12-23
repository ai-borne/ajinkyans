import type { BrowserContext, Page, Route } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { BOT_CHECK, POLICY_MODE, policyHeader } from "../lib/content-policy.ts";
import { E2E_ADDRESSES, TURNSTILE_TEST_KEYS } from "../lib/e2e-env.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { signLoginClearance, turnstileCookieName } from "../lib/turnstile.ts";
import { FEED_PHOTOS, MEMBER_EMAIL } from "./fake-data.ts";
import { expect, test } from "./member.ts";
import { test as signedOut, watchPolicy } from "./policy-reports.ts";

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
  await expect(page.getByRole("button", { name: copy.login.continue })).toBeVisible();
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

// Stands in for Cloudflare's bot check at its real address: a script that draws a frame and hands back a token.
const BOT_CHECK_WORDS = "Made-up check";
const BOT_CHECK_SCRIPT = `window.turnstile = {
  render(host, options) {
    const frame = document.createElement("iframe");
    frame.src = "${BOT_CHECK}/made-up";
    host.append(frame);
    this.done = options.callback;
    return "made-up";
  },
  execute() { this.done("made-up-token"); },
  reset() {},
  remove() {},
};`;
const botCheck = (route: Route) =>
  route.request().resourceType() === "script"
    ? route.fulfill({ contentType: "text/javascript", body: BOT_CHECK_SCRIPT })
    : route.fulfill({ contentType: "text/html", body: `<p>${BOT_CHECK_WORDS}</p>` });

test("the bot check draws its frame, and Google sign-in goes there and comes back signed in", async ({ memberPage: page, context, baseURL }) => {
  await context.clearCookies();
  await page.route(`${BOT_CHECK}/**`, botCheck);
  // Cloudflare's own answer to the server cannot be made up here, so the pass it leads to is.
  await page.route("**/api/v1/auth/turnstile", async (route) => {
    const value = await signLoginClearance(TURNSTILE_TEST_KEYS.secret);
    await context.addCookies([{ name: turnstileCookieName(), value, url: baseURL! }]);
    await route.fulfill({ json: { ok: true } });
  });
  await page.route(`${E2E_ADDRESSES.backend}/auth/v1/authorize**`, (route) => {
    const asked = new URL(route.request().url()).searchParams;
    expect(asked.get("provider")).toBe("google");
    const back = new URL(asked.get("redirect_to")!);
    back.searchParams.set("code", MEMBER_EMAIL);
    return route.fulfill({ contentType: "text/html", body: `<a href="${back.href.replaceAll("&", "&amp;")}">Google stand-in</a>` });
  });

  await page.goto("/login");
  await expect(page.frameLocator("main iframe").getByText(BOT_CHECK_WORDS)).toBeAttached();
  await page.getByRole("button", { name: copy.login.continue }).click();
  await page.getByRole("link", { name: "Google stand-in" }).click();
  await expect(page).toHaveURL((url) => url.pathname === MEMBER_PATHS.feed);
  await expect(page.getByRole("heading", { level: 1, name: copy.nav.feed, exact: true })).toBeVisible();
});

test("a toast shows, with its own styles", async ({ memberPage: page }) => {
  await page.route("**/rest/v1/photo_likes**", (route) => route.abort());
  await page.goto(MEMBER_PATHS.feed);
  // The first one is still waiting for review, so it has no Like.
  const tile = page.locator(`button[data-photo-id="${FEED_PHOTOS[1]!.id}"]`);
  await expect(tile.getByRole("img")).toHaveCSS("opacity", "1");
  await tile.click();
  await page.getByRole("dialog").getByRole("button", { name: copy.likes.like }).click();
  await expect(page.getByText(copy.likes.failed)).toBeVisible();
  // The toasts bring their styles as an inline style element; without them the list would sit in the page's flow.
  await expect(page.locator("[data-sonner-toaster]")).toHaveCSS("position", "fixed");
});
