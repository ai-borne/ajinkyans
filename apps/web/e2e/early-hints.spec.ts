import { readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { E2E_ADDRESSES } from "../lib/e2e-env.ts";
import { FEED_PHOTOS, MEMBER_EMAIL } from "./fake-data.ts";
import { expect, signIn, test } from "./member.ts";
import type { Screen } from "./screen-parts.ts";
import { SCREENS } from "./screens.ts";

// Cloudflare's Early Hints is on for the live site. It remembers the Link header of an address, and sends it to whoever asks for
// that address next, before the app has said who they are. So the header may name only files every visitor may have: the build's
// own styles, scripts and letters. A photograph there would tell a stranger its id. React writes the header by itself, from the
// pictures it finds first on a page, so an ordinary change to a screen could put one there.

const BUILT = "/_next/static/";
/** What a Link header names besides the build's own files: a photograph, on this site or in its storage, or anything else. */
const besidesTheBuild = (link = "") => [...link.matchAll(/<([^>]*)>/g)].map((match) => match[1]!).filter((address) => !address.startsWith(BUILT));

type Address = Pick<Screen, "name" | "path" | "as" | "status" | "before">;
const PAGES: readonly Address[] = [
  ...SCREENS,
  { name: "the way in", path: "/enter", status: 307 },
  { name: "the old upload page", path: "/upload", status: 307 },
  { name: "an address that is not there", path: "/no-such-page", as: null, status: 404 },
];

for (const { name, path, as = MEMBER_EMAIL, status = 200, before } of PAGES) {
  test(`${name}: the Link header names no photograph`, async ({ context }) => {
    if (as !== null) await signIn(context, as);
    await before?.(context, E2E_ADDRESSES.member);
    const address = new URL(path, E2E_ADDRESSES.member);
    const page = await context.request.get(address.href, { maxRedirects: 0 });
    expect(page.status()).toBe(status);
    expect(besidesTheBuild(page.headers().link)).toEqual([]);

    // The same address, as the app asks for it when a member goes there from another screen.
    address.searchParams.set("_rsc", "");
    const inside = await context.request.get(address.href, { headers: { RSC: "1" } });
    expect(besidesTheBuild(inside.headers().link)).toEqual([]);
  });
}

test("the check sees a photograph, wherever it stands in the header", () => {
  const style = `<${BUILT}css/look.css>; rel=preload; as="style"`;
  const photo = `/api/v1/photos/${FEED_PHOTOS[0]!.id}/image/display?v=1`;
  const stored = `https://storage.example/photos/${FEED_PHOTOS[0]!.id}/display.jpg?X-Amz-Signature=made-up`;
  expect(besidesTheBuild(undefined)).toEqual([]);
  expect(besidesTheBuild(style)).toEqual([]);
  expect(besidesTheBuild(`${style}, <${photo}>; rel=preload; as="image"; fetchpriority="high", <${stored}>; rel=preload; as="image"`)).toEqual([photo, stored]);
});

test("every page the app has is asked", () => {
  const app = join(import.meta.dirname, "../app");
  const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => basename(file) === "page.tsx")
    .map((file) => `/${dirname(file).split("/").filter((part) => part !== "." && !/^\(.*\)$/.test(part)).join("/")}`);
  const asked = PAGES.map(({ path }) => new URL(path, E2E_ADDRESSES.member).pathname);
  expect(routes.length).toBeGreaterThan(10);
  expect(routes.filter((route) => !asked.some((path) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`).test(path)))).toEqual([]);
});
