import { copy } from "../content/copy/index.ts";
import { BOT_CHECK } from "../lib/bot-check.ts";
import { policyHeader } from "../lib/content-policy.ts";
import { expect, test } from "./policy-reports.ts";

// `pnpm --filter web dev`, started the same way but with no secrets (vite.e2e-dev.config.ts). It once stopped starting and
// nothing noticed. Like every browser test, this one also fails on anything the content policy stops (policy-reports.ts).

// The first page is prepared while the browser waits.
test.setTimeout(120_000);

test("the development server opens a page that works, and stays connected to reload it", async ({ page }) => {
  const connected = page.waitForEvent("console", (message) => message.text() === "[vite] connected.");
  // Asked for by the page's own script, so the page is live and not only the server's HTML.
  const botCheck = page.waitForRequest((request) => request.url().startsWith(BOT_CHECK));
  const response = await page.goto("/login");
  expect(response?.status()).toBe(200);
  await connected;
  await expect(page.getByRole("button", { name: copy.login.continue.google })).toBeEnabled();
  await botCheck;
});

test("it allows React's development checks, which the real build does not (policy.spec.ts)", async ({ request }) => {
  expect((await request.get("/login")).headers()[policyHeader()]).toContain("'unsafe-eval'");
});
