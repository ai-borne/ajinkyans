import type { APIRequestContext } from "@playwright/test";
import { PUBLIC_PATHS } from "../lib/public-paths.ts";
import { RETIRED_LINK_PAGE } from "../lib/retired-links.ts";
import { expect, test, watchPolicy } from "./policy-reports.ts";

// The content policy on the real build's signed-out pages. Every other browser test watches for reports too (policy-reports.ts).

const PATHS = ["/", "/login", PUBLIC_PATHS.privacy, PUBLIC_PATHS.rules, RETIRED_LINK_PAGE, "/shared", "/no-such-page"];
const REPORT_ONLY = "content-security-policy-report-only";

type Served = { html: string; code: string | undefined };

async function serve(request: APIRequestContext, path: string, headers: Record<string, string> = {}): Promise<Served> {
  const response = await request.get(path, { headers });
  return { html: await response.text(), code: /'nonce-([^']+)'/.exec(response.headers()[REPORT_ONLY] ?? "")?.[1] };
}

const codesOn = (html: string) => [...html.matchAll(/<script\b[^>]*\bnonce="([^"]*)"/g)].map((match) => match[1]);

for (const path of PATHS) {
  test(`${path} opens with nothing the policy would stop`, async ({ page }) => {
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.getByRole("main")).toBeVisible();
  });

  test(`${path} gives its scripts the code in its own policy, new each time`, async ({ request }) => {
    const [first, second] = [await serve(request, path), await serve(request, path)];
    for (const { html, code } of [first, second]) {
      expect(code).toBeTruthy();
      expect(codesOn(html).length).toBeGreaterThan(0);
      expect(new Set(codesOn(html))).toEqual(new Set([code]));
    }
    expect(first.code).not.toBe(second.code);
  });
}

test("a visitor's own code never reaches a page", async ({ request }) => {
  const policy = "script-src 'nonce-visitorschoice'";
  const { html, code } = await serve(request, "/login", { "Content-Security-Policy": policy, "Content-Security-Policy-Report-Only": policy });
  expect(html).not.toContain("visitorschoice");
  expect(code).not.toBe("visitorschoice");
});

test("the visitor counter is kept off a page at a family link's address", async ({ request }) => {
  expect((await request.get("/s/made-up/more")).headers()["cache-control"]).toContain("no-transform");
  expect((await request.get("/login")).headers()["cache-control"]).not.toContain("no-transform");
});

test.describe("with the service worker the other tests leave out", () => {
  test.use({ serviceWorkers: "allow" });
  test("it registers and fills its cache with nothing the policy would stop", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active !== null)).toBe(true);
  });
});

test("a script without the code is reported, so an empty list of reports means something", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  try {
    const reports = await watchPolicy(context);
    const page = await context.newPage();
    await page.goto("/login");
    await page.evaluate(() => {
      const script = document.createElement("script");
      script.textContent = "window.injected = true";
      document.body.appendChild(script);
    });
    await expect.poll(() => reports.filter((report) => report.includes("script-src-elem inline"))).toHaveLength(1);
  } finally {
    await context.close();
  }
});
