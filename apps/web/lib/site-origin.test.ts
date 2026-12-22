import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALIAS_HOSTS, SITE_HOST, SITE_ORIGIN, canonicalRedirect } from "./site-origin.ts";

const ask = (address: string) => canonicalRedirect(new URL(address));

describe("the site's one address", () => {
  it("is https and has no path", () => {
    assert.equal(new URL(SITE_ORIGIN).protocol, "https:");
    assert.equal(new URL(SITE_ORIGIN).origin, SITE_ORIGIN);
    assert.equal(SITE_HOST, new URL(SITE_ORIGIN).host);
    assert.ok(!ALIAS_HOSTS.includes(SITE_HOST));
  });

  it("is where every other name of the site leads, keeping the path and the query", () => {
    for (const host of ALIAS_HOSTS) {
      const response = ask(`https://${host}/batch/1978?from=reunion`);
      assert.equal(response?.status, 308, host);
      assert.equal(response?.headers.get("location"), `${SITE_ORIGIN}/batch/1978?from=reunion`, host);
    }
  });

  it("is reached over https in one step, even from http on another name", () => {
    assert.equal(ask(`http://${SITE_HOST}/login`)?.headers.get("location"), `${SITE_ORIGIN}/login`);
    assert.equal(ask(`http://${ALIAS_HOSTS[0]}/login`)?.headers.get("location"), `${SITE_ORIGIN}/login`);
  });

  it("is left alone when it is already right, and so is a computer's own address", () => {
    for (const address of [`${SITE_ORIGIN}/`, "http://localhost:5173/", "http://127.0.0.1:4174/login"]) {
      assert.equal(ask(address), null, address);
    }
  });

  it("can never be changed by what is in the path", () => {
    for (const path of ["//evil.example/x", "/\\evil.example", "/@evil.example", "/https://evil.example"]) {
      const location = ask(`https://${ALIAS_HOSTS[0]}${path}`)?.headers.get("location") ?? "";
      assert.equal(new URL(location).origin, SITE_ORIGIN, path);
    }
  });

  it("does not pass a family link's address on as a referrer", () => {
    assert.equal(ask(`https://${ALIAS_HOSTS[0]}/s/token`)?.headers.get("referrer-policy"), "no-referrer");
  });
});
