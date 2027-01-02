import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { memberFetch } from "./member-fetch.ts";
import { appSourceFiles } from "./source-files.ts";

const root = join(import.meta.dirname, "..");

describe("a member's call to the app's own routes", () => {
  const call = async (status: number) => {
    let wiped = 0;
    const answer = new Response(null, { status });
    const given = await memberFetch("/api/v1/anything", {}, { fetch: async () => answer, sessionEnded: () => void (wiped += 1) });
    assert.equal(given, answer);
    return wiped;
  };

  it("hands the answer back as it is, and wipes the device when that answer says the session has ended", async () => {
    assert.equal(await call(401), 1);
    for (const status of [200, 202, 400, 403, 404, 409, 429, 503]) assert.equal(await call(status), 0, String(status));
  });

  it("has the phone's copy wiped of a photograph that the answer says is not there", async () => {
    const told: unknown[] = [];
    const path = "/api/v1/photos/7d3f5a52-0c2e-4f6e-9a55-000000000001/tags";
    for (const status of [404, 200]) await memberFetch(path, {}, { fetch: async () => new Response(null, { status }), photoGone: (...said) => void told.push(said) });
    assert.deepEqual(told, [[404, path], [200, path]]);
  });

  it("is how every member screen calls them; the calls made by people who are not signed in are the exceptions", () => {
    const direct = appSourceFiles(root)
      .filter((path) => /\bfetch\(\s*(?:[`"']\/api\/|\w+Path\()|: Fetch = fetch\b|fetcher = fetch\b/.test(readFileSync(path, "utf8")))
      .map((path) => relative(root, path));
    // The one server file here asks Apple, not us (lib/apple-token.ts). Signing in, the founder's check while signing up, and a family link's own list.
    assert.deepEqual(direct.sort(), ["lib/apple-token.ts", "view-models/use-login.ts", "view-models/use-profile-create.ts", "view-models/use-shared.ts"]);
  });
});
