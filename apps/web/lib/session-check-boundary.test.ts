import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

// The sign-in is checked two ways. Reads check the session's signature on this server (no call to the sign-in service);
// anything that writes, or cannot be undone, asks the sign-in service, so a signed-out or revoked session stops at once.
// This keeps the fast check from spreading to a route that should use the slow one.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (path: string) => read(path).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

const FAST_ROUTES = ["app/api/v1/feed/route.ts", "app/api/v1/photos/[id]/image/[variant]/route.ts", "app/api/v1/photos/gone/route.ts"];

describe("session check boundary", () => {
  it("lets only the three routes that read photographs, a page of cards, one picture and which kept ones are to go, use the fast local check", () => {
    const users = appSourceFiles(root)
      .map((file) => relative(root, file))
      .filter((file) => /check:\s*"local"/.test(code(file)));
    assert.deepEqual(users.sort(), [...FAST_ROUTES].sort());
  });

  it("makes every other route that signs a member in use the default, which asks the sign-in service", () => {
    const routes = appSourceFiles(root)
      .map((file) => relative(root, file))
      .filter((file) => /^app\/api\/.*route\.ts$/.test(file) && !FAST_ROUTES.includes(file));
    const callers = routes.filter((file) => /authedClient\(/.test(code(file)));
    assert.ok(callers.length >= 6, "expected the write routes to be found");
    for (const file of callers) assert.match(code(file), /authedClient\(request\)/, file);
  });

  it("keeps the share, account and removal paths on the default check", () => {
    assert.match(code("lib/share-post.ts"), /authedClient\(request\)/);
    assert.match(code("app/api/v1/account/delete/route.ts"), /authedClient\(request\)/);
    // Both removals, a photograph's and a post's, are this one.
    assert.match(code("lib/removal-route.ts"), /authedClient\(request\)/);
    assert.match(code("app/api/v1/uploads/route.ts"), /authedClient\(request\)/);
  });

  it("makes the default in authedClient the network check, and the fast one an explicit choice", () => {
    const http = code("lib/http.ts");
    assert.match(http, /check:\s*SessionCheck\s*=\s*"network"/);
    assert.match(http, /verifySessionIdentity\(/);
    assert.match(http, /readSessionIdentity\(/);
  });

  it("checks the session once in the middleware and once for the page, both without a network call", () => {
    assert.doesNotMatch(code("middleware.ts"), /getUser\(/);
    assert.match(code("middleware.ts"), /readSessionIdentity\(/);
    // The page's check lives in lib/viewer-load.ts, which lib/viewer.ts and the sign-in callback both use.
    assert.doesNotMatch(code("lib/viewer-load.ts"), /getUser\(/);
    assert.match(code("lib/viewer-load.ts"), /readSessionIdentity\(/);
    assert.match(code("lib/viewer.ts"), /loadViewer\(/);
  });

  it("calls getUser or getClaims on the server only inside the one session module", () => {
    const direct = appSourceFiles(root)
      .map((file) => relative(root, file))
      .filter((file) => !/^(view-models|components)\//.test(file))
      .filter((file) => /auth\.(getUser|getClaims)\(/.test(code(file)));
    assert.deepEqual(direct, ["lib/session-claims.ts"]);
  });
});
