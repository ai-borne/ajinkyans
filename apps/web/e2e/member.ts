import { createServerClient } from "@supabase/ssr";
import type { Page } from "@playwright/test";
import { E2E_ADDRESSES, FAKE_KEYS } from "../lib/e2e-env.ts";
import { samplePhotonImage } from "../lib/image-fixtures.ts";
import { MEMBER_EMAIL } from "./fake-data.ts";
import { expect, test as base } from "./policy-reports.ts";

// What every member test starts from: a browser signed in as the made-up member, with made-up pictures, that can reach
// nothing but the test's own two servers.

type SessionCookie = { name: string; value: string };

// Signs in through the library the app itself uses, so the cookies are exactly the ones the app reads.
async function sessionCookies(email: string): Promise<SessionCookie[]> {
  const kept: SessionCookie[] = [];
  const client = createServerClient(E2E_ADDRESSES.backend, FAKE_KEYS.anon, {
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        for (const { name, value } of cookies) if (value) kept.push({ name, value });
      },
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: "made-up" });
  if (error) throw error;
  return kept;
}

const LOCAL = new Set<string>([E2E_ADDRESSES.member, E2E_ADDRESSES.backend]);
// Cloudflare's bot check is the one outside script the app loads. It is stopped, and any other outside request fails the test.
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
// Members' and family links' addresses alike.
const PICTURE = "**/photos/*/image/*";

type Fixtures = { signedInAs: string; memberPage: Page };
type WorkerFixtures = { picture: Buffer };

export const test = base.extend<Fixtures, WorkerFixtures>({
  picture: [
    // Playwright reads the first argument's names, so it must be written as an empty pattern.
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const image = samplePhotonImage({ width: 480, height: 360, seed: 3 });
      const bytes = Buffer.from(image.get_bytes_jpeg(80));
      image.free();
      await provide(bytes);
    },
    { scope: "worker" },
  ],
  signedInAs: [MEMBER_EMAIL, { option: true }],
  memberPage: async ({ page, context, picture, signedInAs }, provide) => {
    const outside: string[] = [];
    const failed: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) failed.push(`${response.status()} ${response.url()}`);
    });
    await context.addCookies((await sessionCookies(signedInAs)).map((cookie) => ({ ...cookie, url: E2E_ADDRESSES.member })));
    await context.route(
      (url) => url.protocol.startsWith("http") && !LOCAL.has(url.origin),
      (route) => {
        const { origin } = new URL(route.request().url());
        if (origin !== TURNSTILE_ORIGIN) outside.push(origin);
        return route.abort();
      },
    );
    await context.route(PICTURE, (route) => route.fulfill({ contentType: "image/jpeg", body: picture }));
    await provide(page);
    expect(outside, "requests that left this computer").toEqual([]);
    expect(failed, "answers that were server errors").toEqual([]);
  },
});

export { expect };
