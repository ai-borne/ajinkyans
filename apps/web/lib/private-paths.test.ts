import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { isPrivatePath, PRIVATE_PREFIXES } from "./private-paths.ts";

const root = join(import.meta.dirname, "..");
const folders = (path: string) =>
  readdirSync(join(root, path), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

describe("isPrivatePath", () => {
  it("is true for a private page, and for anything under it", () => {
    for (const prefix of PRIVATE_PREFIXES) {
      assert.equal(isPrivatePath(prefix), true, prefix);
      assert.equal(isPrivatePath(`${prefix}/anything/below`), true, `${prefix}/anything/below`);
    }
  });

  it("is false for the public pages and files, and for a look-alike name", () => {
    for (const path of ["/", "/login", "/manifest.webmanifest", "/sw.js", "/og.png", "/icon.svg", "/fonts/inter-latin.woff2", "/archived", "/photography", "/apiary"]) {
      assert.equal(isPrivatePath(path), false, path);
    }
  });
});

describe("the Settings page", () => {
  it("is private, so it is sent no-store and noindex and the service worker never keeps it", () => {
    assert.ok((PRIVATE_PREFIXES as readonly string[]).includes("/settings"));
    assert.equal(isPrivatePath("/settings"), true);
    assert.equal(isPrivatePath("/settings/anything"), true);
  });
});

describe("a batch family link (Phase 11)", () => {
  it("is private where it opens and where it is shown, so neither is ever kept, indexed or cached", () => {
    for (const path of ["/s/some-token", "/shared", "/api/v1/shared/photos"]) assert.equal(isPrivatePath(path), true, path);
    assert.equal(isPrivatePath("/sharedx"), false);
    assert.equal(isPrivatePath("/sx"), false);
  });
});

describe("the one list of private paths", () => {
  it("covers every member folder, the API, the auth routes' members, the family link and the retired links, so a new page cannot be forgotten", () => {
    const expected = [...folders("app/(member)"), "api", "g", "glance", "s", "shared"];
    for (const folder of expected) assert.equal(isPrivatePath(`/${folder}`), true, `/${folder} is not in PRIVATE_PREFIXES`);
  });

  it("lists nothing that does not exist, so a renamed page cannot leave a stale entry behind", () => {
    const known = new Set([...folders("app/(member)"), "api", "g", "glance", "s", "shared"]);
    for (const family of ["s", "shared"]) assert.ok(folders("app").includes(family), `app/${family} is missing`);
    for (const prefix of PRIVATE_PREFIXES) assert.ok(known.has(prefix.slice(1)), `${prefix} has no page or route`);
  });

  it("is what middleware and robots.txt read, with no second copy", () => {
    const middleware = readFileSync(join(root, "middleware.ts"), "utf8");
    const robots = readFileSync(join(root, "app/robots.ts"), "utf8");
    for (const source of [middleware, robots]) {
      assert.match(source, /private-paths/);
      assert.doesNotMatch(source, /"\/onboarding"/);
    }
  });
});
