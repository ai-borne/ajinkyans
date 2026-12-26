import { expect, test } from "@playwright/test";
import { DIAGNOSTICS_PATH } from "../lib/diagnostics-sentry";

// A real screen that really breaks, in the built app. The servers of these tests have no SENTRY_DSN, so nothing goes further than them.

const PERSONAL = ["Rahul Patil", "rahul@example.com", "IMG_2031.jpg", "sb-access-token=abc"];

test("a screen that breaks is reported once, with where in the code it broke and nothing personal", async ({ page }) => {
  await page.addInitScript((words) => {
    const register = () => {
      throw new TypeError(words);
    };
    Object.defineProperty(navigator, "serviceWorker", { value: { controller: null, register } });
  }, PERSONAL.join(" "));
  const reports: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === DIAGNOSTICS_PATH) reports.push(request.postData() ?? "");
  });
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === DIAGNOSTICS_PATH);
  await page.goto("/login?error=turnstile&email=rahul@example.com");
  expect((await answered).status()).toBe(204);
  await page.waitForLoadState("networkidle");
  expect(reports).toHaveLength(1);
  const [report = ""] = reports;
  expect(report).toContain('"type":"TypeError"');
  expect(report).toMatch(/app:\/\/\/_next\/static\/chunks\/v2-/);
  for (const words of [...PERSONAL, "rahul", "turnstile", "http"]) expect(report).not.toContain(words);
});

test("a page that works sends no report and downloads nothing for one", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  expect(asked).not.toContain(DIAGNOSTICS_PATH);
});
