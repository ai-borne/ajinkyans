import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHARE_COOKIE, readCookie } from "./family-cookie.ts";

describe("a cookie read from a request", () => {
  it("is found by its whole name, and what was written in it comes back", () => {
    assert.equal(readCookie(`a=1; ${SHARE_COOKIE}=b%3Dc=d; x${SHARE_COOKIE}=no`, SHARE_COOKIE), "b=c=d");
    assert.equal(readCookie(`x${SHARE_COOKIE}=no`, SHARE_COOKIE), null);
    assert.equal(readCookie(null, SHARE_COOKIE), null);
  });

  it("is as good as not there when it is broken", () => {
    for (const broken of ["%", "%E0%A4%A", "%zz", "abc%"]) assert.equal(readCookie(`${SHARE_COOKIE}=${broken}`, SHARE_COOKIE), null, broken);
  });
});
