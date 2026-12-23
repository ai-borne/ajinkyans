import { ALIAS_HOSTS, SITE_ORIGIN } from "../lib/site-origin.ts";
import { expect, test } from "./policy-reports.ts";

// The real built worker: the rules themselves are tested in lib/site-origin.test.ts and lib/security-headers.test.ts.
for (const path of ["/", "/login", "/archive", "/api/v1/shared/photos"]) {
  test(`${path} carries the security headers`, async ({ request }) => {
    const headers = (await request.get(path, { maxRedirects: 0 })).headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["cross-origin-resource-policy"]).toBe("same-origin");
    expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(headers["referrer-policy"]).toBeTruthy();
    expect(headers["strict-transport-security"], "never learnt from a computer's own address").toBeUndefined();
  });
}

for (const host of ALIAS_HOSTS) {
  test(`${host} leads to the same page at the real address`, async ({ request }) => {
    const response = await request.get("/login?next=1", { headers: { Host: host }, maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`${SITE_ORIGIN}/login?next=1`);
  });
}
