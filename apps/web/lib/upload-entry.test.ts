import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addRequest, uploadEntryHref, uploadFabHref, uploadRedirect } from "./upload-entry.ts";

const now = new Date("2026-12-19T00:00:00Z");

describe("uploadEntryHref", () => {
  it("opens the upload sheet in Me, with the batch when one is given", () => {
    assert.equal(uploadEntryHref(null), "/me?add=1");
    assert.equal(uploadEntryHref(1998), "/me?add=1&batch=1998");
  });

  it("drops a batch outside the batch years", () => {
    assert.equal(uploadEntryHref(1800, now), "/me?add=1");
    assert.equal(uploadEntryHref(3000, now), "/me?add=1");
    assert.equal(uploadEntryHref(1998.5, now), "/me?add=1");
  });
});

describe("uploadRedirect, for the old /upload address", () => {
  it("sends /upload?batch=1998 to /me?add=1&batch=1998", () => {
    assert.equal(uploadRedirect({ batch: "1998" }, now), "/me?add=1&batch=1998");
  });

  it("drops a bad batch", () => {
    for (const batch of ["", "abc", "1800", "3000", "1998x", " 1998", "1998&next=//evil.example", undefined]) {
      assert.equal(uploadRedirect({ batch }, now), "/me?add=1", String(batch));
    }
  });

  it("drops a batch given more than once, rather than guessing which one", () => {
    assert.equal(uploadRedirect({ batch: ["1998", "2001"] }, now), "/me?add=1");
  });

  it("carries nothing else in the query over", () => {
    const target = uploadRedirect({ batch: "1998", next: "https://evil.example", add: "0", redirect: "//evil" }, now);
    assert.equal(target, "/me?add=1&batch=1998");
    const url = new URL(target, "https://ajinkyans.com");
    assert.equal(url.origin, "https://ajinkyans.com");
    assert.deepEqual([...url.searchParams.keys()], ["add", "batch"]);
  });
});

describe("addRequest, read by Me", () => {
  it("opens the upload sheet only for add=1, with a valid batch or none", () => {
    assert.deepEqual(addRequest({ add: "1", batch: "1998" }, now), { open: true, batchYear: 1998 });
    assert.deepEqual(addRequest({ add: "1" }, now), { open: true, batchYear: null });
    assert.deepEqual(addRequest({ add: "1", batch: "nope" }, now), { open: true, batchYear: null });
  });

  it("stays closed for anything else", () => {
    for (const add of [undefined, "", "0", "true", "yes", ["1", "1"]]) {
      assert.deepEqual(addRequest({ add, batch: "1998" }, now), { open: false, batchYear: 1998 }, String(add));
    }
  });
});

describe("uploadFabHref", () => {
  it("is shown on the Feed only", () => {
    assert.equal(uploadFabHref("/archive", null), "/me?add=1");
    for (const pathname of ["/me", "/settings", "/batch/1998", "/photo/abc", "/notifications", "/archive/x"]) {
      assert.equal(uploadFabHref(pathname, null), null, pathname);
    }
  });

  it("carries the Feed's batch when the Feed is filtered to one", () => {
    assert.equal(uploadFabHref("/archive", 2001, now), "/me?add=1&batch=2001");
    assert.equal(uploadFabHref("/archive", 1800, now), "/me?add=1");
  });
});
