import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bearerToken, fromOurPage, refuseOtherSites } from "./request-source.ts";

// A browser sends the member's cookie by itself, so a change that rests on it is taken only from our own pages. A phone app sends its
// sign-in in a header, which no other website can make a browser do, and is let through.
const ask = (method: string, headers: Record<string, string> = {}) => new Request("https://ajinkyans.com/api/v1/shares", { method, headers });
const CHANGES = ["POST", "PUT", "PATCH", "DELETE"];

describe("a request that changes something", () => {
  it("is refused when the browser says that another site sent it, one beside ours included", async () => {
    for (const method of CHANGES) {
      for (const site of ["cross-site", "same-site"]) {
        const answer = refuseOtherSites(ask(method, { "sec-fetch-site": site, cookie: "sb-db-auth-token=x" }));
        assert.equal(answer?.status, 403, `${method} ${site}`);
        assert.match(answer?.headers.get("cache-control") ?? "", /no-store/);
      }
    }
  });

  it("goes on from our own pages, from the address bar, and from a browser too old to say", () => {
    for (const method of CHANGES) for (const headers of [{ "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "none" }, {}]) assert.equal(refuseOtherSites(ask(method, headers as Record<string, string>)), null, method);
  });

  it("goes on when it carries a sign-in token, wherever it comes from", () => {
    assert.equal(refuseOtherSites(ask("POST", { "sec-fetch-site": "cross-site", authorization: "Bearer abc" })), null);
  });

  it("is not let through by a header that holds no token", () => {
    for (const authorization of ["", "Bearer", "Bearer ", "Basic abc"]) assert.equal(refuseOtherSites(ask("POST", { "sec-fetch-site": "cross-site", authorization }))?.status, 403, authorization);
  });
});

describe("a request that only reads", () => {
  it("is never refused for where it comes from: a link in an email leads here from another site", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) assert.equal(refuseOtherSites(ask(method, { "sec-fetch-site": "cross-site" })), null, method);
  });
});

describe("where a request comes from", () => {
  it("is our own page only when the browser says so, or is too old to say", () => {
    assert.deepEqual([ask("POST"), ...["same-origin", "same-site", "cross-site", "none"].map((site) => ask("POST", { "sec-fetch-site": site }))].map(fromOurPage), [true, true, false, false, false]);
  });

  it("and its sign-in token is read in one way", () => {
    assert.deepEqual(["Bearer abc", "bearer  abc ", "Basic abc", "Bearer ", ""].map((authorization) => bearerToken(ask("GET", { authorization }))), ["abc", "abc", null, null, null]);
  });
});
