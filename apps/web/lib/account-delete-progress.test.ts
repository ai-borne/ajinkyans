import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROGRESS_LIFETIME_MS, doneDigest, readProgress, signProgress } from "./account-delete-progress.ts";

const secret = "server-only-secret";
const member = "00000000-0000-4000-8000-00000000a001";
const other = "00000000-0000-4000-8000-00000000a002";
const after = "00000000-0000-4000-8b00-000000000003";
const now = 1_800_000_000_000;

describe("the progress token between rounds of an account deletion", () => {
  it("reads back what was signed, for the same member, while it is fresh", async () => {
    const done = await doneDigest(["a", "b"]);
    const token = await signProgress(secret, member, { after, done }, now);
    assert.deepEqual(await readProgress(secret, member, token, now + 1000), { after, done });
  });

  it("is nothing for another member, another secret, once it is stale, or when any part of it is changed", async () => {
    const done = await doneDigest([after]);
    const token = await signProgress(secret, member, { after, done }, now);
    assert.equal(await readProgress(secret, other, token, now), null);
    assert.equal(await readProgress("another-secret", member, token, now), null);
    assert.equal(await readProgress(secret, member, token, now + PROGRESS_LIFETIME_MS + 1), null);
    const [cursor, digest, expires, signature] = token.split(".");
    const later = "00000000-0000-4000-8b00-0000000000ff";
    for (const changed of [
      [later, digest, expires, signature],
      [cursor, await doneDigest([]), expires, signature],
      [cursor, digest, String(Number(expires) + 60_000), signature],
      [cursor, digest, expires, `${signature?.slice(0, -1)}${signature?.endsWith("0") ? "1" : "0"}`],
    ]) {
      assert.equal(await readProgress(secret, member, changed.join("."), now), null, changed.join("."));
    }
  });

  it("is nothing for anything that is not a token, and never throws", async () => {
    for (const token of [undefined, null, 7, "", "a.b.c.d", "...", `${after}.x.1.y`, "a".repeat(5000), {}]) {
      assert.equal(await readProgress(secret, member, token, now), null, String(token));
    }
  });

  it("is nothing when its end is further away than a token is ever given, even if signed", async () => {
    const token = await signProgress(secret, member, { after, done: await doneDigest([]) }, now + PROGRESS_LIFETIME_MS * 10);
    assert.equal(await readProgress(secret, member, token, now), null);
  });

  it("refuses to sign without a secret, so a missing setting can never sign with an empty key", async () => {
    await assert.rejects(() => signProgress("", member, { after, done: "0".repeat(64) }, now));
    assert.equal(await readProgress("", member, "x", now), null);
  });

  it("digests the ids already done in order, so a photograph added behind the cursor changes it", async () => {
    assert.match(await doneDigest([after]), /^[0-9a-f]{64}$/);
    assert.equal(await doneDigest(["a", "b"]), await doneDigest(["a", "b"]));
    assert.notEqual(await doneDigest(["a", "b"]), await doneDigest(["a", "c", "b"]));
    assert.notEqual(await doneDigest(["ab"]), await doneDigest(["a", "b"]));
  });
});
