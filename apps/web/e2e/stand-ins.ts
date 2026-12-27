import type { BrowserContext, Page, Route } from "@playwright/test";
import type { SignInProvider } from "@ajinkyans/core";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { E2E_ADDRESSES, TURNSTILE_TEST_KEYS } from "../lib/e2e-env.ts";
import { signLoginClearance, turnstileCookieName } from "../lib/turnstile.ts";
import { MEMBER_EMAIL } from "./fake-data.ts";
import { expect } from "./policy-reports.ts";

// Stands in for the two outside sites a sign-in passes through, each at its real address: Cloudflare's bot check, and Google or Apple.

export const BOT_CHECK_WORDS = "Made-up check";
export const PROVIDER_WORDS: Record<SignInProvider, string> = { google: "Google stand-in", apple: "Apple stand-in" };

// A script that draws a frame and hands back a token, as Cloudflare's does: each widget answers for itself, never twice the same, and
// by itself unless it is to wait until it is told. One that shows itself only when it has something to ask is never seen here.
const BOT_CHECK_SCRIPT = `const answers = [];
let given = 0;
window.turnstile = {
  render(host, options) {
    const frame = document.createElement("iframe");
    frame.src = "${BOT_CHECK}/made-up";
    frame.title = "${BOT_CHECK_WORDS}";
    frame.hidden = options.appearance === "interaction-only";
    host.append(frame);
    const id = String(answers.push(options.callback) - 1);
    if (options.execution !== "execute") setTimeout(() => this.execute(id));
    return id;
  },
  execute(id) { answers[id]("made-up-token-" + (given += 1)); },
  reset() {},
  remove() {},
};`;

/** Answers for the bot check. `held` keeps its script back until it settles. */
export async function standInForBotCheck(page: Page | BrowserContext, held: Promise<void> = Promise.resolve()) {
  await page.route(`${BOT_CHECK}/**`, async (route: Route) => {
    if (route.request().resourceType() !== "script") return route.fulfill({ contentType: "text/html", body: `<p>${BOT_CHECK_WORDS}</p>` });
    await held;
    return route.fulfill({ contentType: "text/javascript", body: BOT_CHECK_SCRIPT });
  });
}

/** Answers for Cloudflare's reply to the server, and for Google's or Apple's page, which leads back signed in as the made-up member, or with whatever `answer` says. */
export async function standInForProvider(page: Page, context: BrowserContext, site: string, provider: SignInProvider, answer: Record<string, string> = { code: MEMBER_EMAIL }) {
  // Cloudflare's own answer to the server cannot be made up here, so the pass it leads to is.
  await page.route("**/api/v1/auth/turnstile", async (route) => {
    const value = await signLoginClearance(TURNSTILE_TEST_KEYS.secret);
    await context.addCookies([{ name: turnstileCookieName(), value, url: site }]);
    await route.fulfill({ json: { ok: true } });
  });
  await page.route(`${E2E_ADDRESSES.backend}/auth/v1/authorize**`, (route) => {
    const asked = new URL(route.request().url()).searchParams;
    expect(asked.get("provider")).toBe(provider);
    const back = new URL(asked.get("redirect_to")!);
    for (const [name, value] of Object.entries(answer)) back.searchParams.set(name, value);
    return route.fulfill({ contentType: "text/html", body: `<a href="${back.href.replaceAll("&", "&amp;")}">${PROVIDER_WORDS[provider]}</a>` });
  });
}
