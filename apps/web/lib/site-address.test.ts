import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shareableUrl } from "./native-share.ts";
import { siteAddress } from "./site-address.ts";

const live = "https://site.test";

describe("the address this site's links start with", () => {
  it("is the configured one, without a slash at the end", () => {
    assert.equal(siteAddress(`${live}/api/v1/shares`, `${live}/`), live);
    assert.equal(siteAddress("https://preview.test/api/v1/shares", live), live);
  });

  it("is the request's own when none is configured", () => {
    assert.equal(siteAddress("https://preview.test/api/v1/shares", ""), "https://preview.test");
    assert.equal(siteAddress("https://preview.test/api/v1/shares", undefined), "https://preview.test");
  });

  it("follows the port the app really runs on, on this computer, so the page can share the link", () => {
    for (const page of ["http://localhost:5175", "http://127.0.0.1:5190", "http://[::1]:5175"]) {
      const address = siteAddress(`${page}/api/v1/shares`, "http://localhost:5173");
      assert.equal(address, page);
      assert.notEqual(shareableUrl(`${address}/s/token`, page), null, page);
    }
  });

  it("never lets a request choose the address of a live site, or a live request replace a local one", () => {
    for (const asked of ["http://localhost:5175", "https://evil.test", "http://localhost.evil.test", "http://127.0.0.1.evil.test"]) {
      assert.equal(siteAddress(`${asked}/api/v1/shares`, live), live, asked);
    }
    for (const asked of ["https://evil.test", "http://localhost.evil.test"]) {
      assert.equal(siteAddress(`${asked}/x`, "http://localhost:5173"), "http://localhost:5173", asked);
    }
  });

  it("keeps a configured value that is not an address as it is, rather than trusting the request", () => {
    assert.equal(siteAddress("http://localhost:5175/x", "not an address"), "not an address");
  });
});
