import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addRequest, uploadEntryHref, uploadFab, uploadRedirect } from "./upload-entry.ts";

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

describe("where the floating Add button is", () => {
  it("is on the Feed, a batch and Me, and carries the batch that is on screen", () => {
    assert.deepEqual(uploadFab("/archive", now), { batchYear: null, href: "/me?add=1" });
    assert.deepEqual(uploadFab("/batch/2001", now), { batchYear: 2001, href: "/me?add=1&batch=2001" });
    assert.deepEqual(uploadFab("/me", now), { batchYear: null, href: "/me?add=1" });
  });

  it("is nowhere else: not on Settings, a photograph, the bell's page, an admin's page or a public one", () => {
    for (const pathname of ["/", "/settings", "/photo/abc", "/notifications", "/review", "/directory", "/onboarding", "/waiting", "/login", "/rules", "/privacy", "/shared", "/batch", "/batch/1800", "/batch/2001/x", "/archive/x", "/me/x"]) {
      assert.equal(uploadFab(pathname, now), null, pathname);
    }
  });
});
