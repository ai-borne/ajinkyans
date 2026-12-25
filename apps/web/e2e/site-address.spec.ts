import { join } from "node:path";
import { builtFiles, liveSiteProblems } from "../lib/live-site.ts";
import { ALIAS_HOSTS, SITE_ORIGIN } from "../lib/site-origin.ts";
import { expect, test } from "./policy-reports.ts";

// The real built worker: the rules themselves are tested in lib/site-origin.test.ts and lib/security-headers.test.ts.
for (const path of ["/", "/login", "/archive", "/api/v1/shared/photos"]) {
  test(`${path} carries the security headers`, async ({ request }) => {
    const headers = (await request.get(path, { maxRedirects: 0 })).headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cross-origin-resource-policy"]).toBe("same-origin");
    expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(headers["referrer-policy"]).toBeTruthy();
    expect(headers["strict-transport-security"], "never learnt from a computer's own address").toBeUndefined();
  });
}

// While a deploy spreads, a page can ask for a script that is not there yet. A phone that keeps that answer cannot open the site again.
for (const path of ["/_next/static/chunks/not-there-yet.js", "/_next/static/css/not-there-yet.css"]) {
  test(`${path}, which is missing, is never kept`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(response.headers()["cache-control"]).toContain("no-store");
  });
}

test("the check at the end of a deploy finds nothing wrong with this build", async ({ request }) => {
  const built = builtFiles(join(import.meta.dirname, "../.cloudflare/output/v1/workers/default/assets"));
  const ask = async (path: string) => {
    const response = await request.get(path, { maxRedirects: 0 });
    return { status: response.status(), cacheControl: response.headers()["cache-control"] ?? null, text: () => response.text() };
  };
  expect(await liveSiteProblems(ask, built)).toEqual([]);
});

test("every script and stylesheet of a page is kept, and by a name no phone holds from before 25 December 2026", async ({ request }) => {
  const page = await (await request.get("/login")).text();
  const files = new Set(page.match(/\/_next\/static\/(?:chunks|css)\/[^"'\\ ]+\.(?:js|css)/g));
  expect(files.size).toBeGreaterThan(5);
  for (const file of files) {
    const response = await request.get(file);
    expect(response.status(), file).toBe(200);
    expect(response.headers()["cache-control"], file).toContain("immutable");
    expect(file).toMatch(/\/v2-[^/]+$/);
  }
});

for (const path of ["/sw.js", "/icon.svg", "/fonts/inter-latin.woff2", "/manifest.webmanifest"]) {
  test(`${path}, a public file, still goes through the worker`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });
}

for (const path of ["/.vite/manifest.json", "/vinext-client-entry-manifest.json", "/_headers", "/.assetsignore"]) {
  test(`${path}, a file of the build itself, is not handed out`, async ({ request }) => {
    expect((await request.get(path)).status()).toBe(404);
  });
}

for (const host of ALIAS_HOSTS) {
  test(`${host} leads to the same page at the real address`, async ({ request }) => {
    const response = await request.get("/login?next=1", { headers: { Host: host }, maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`${SITE_ORIGIN}/login?next=1`);
  });
}
