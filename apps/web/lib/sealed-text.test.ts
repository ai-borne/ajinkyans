import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openSealed, seal } from "./sealed-text.ts";

const [secret, purpose, text] = ["server-only", "a test v1", "what nobody may read"];

describe("a text only this server can read", () => {
  it("comes back whole, and looks different each time", async () => {
    const [one, two] = [await seal(secret, purpose, text), await seal(secret, purpose, text)];
    assert.equal(await openSealed(secret, purpose, one), text);
    assert.notEqual(one, two);
    for (const sealed of [one, two]) assert.match(sealed, /^[\w-]+$/);
    assert.ok(!Buffer.from(one, "base64url").toString("latin1").includes(text));
  });

  it("is nothing under another secret or purpose, changed, cut short, or made up", async () => {
    const sealed = await seal(secret, purpose, text);
    assert.equal(await openSealed("another", purpose, sealed), null);
    assert.equal(await openSealed(secret, "another v1", sealed), null);
    const other = (sealed[20] === "A" ? "B" : "A");
    for (const wrong of [sealed.slice(0, 20) + other + sealed.slice(21), sealed.slice(0, 30), "", "%", "abc", undefined]) assert.equal(await openSealed(secret, purpose, wrong), null, String(wrong));
  });

  it("is never made, or opened, without a secret", async () => {
    await assert.rejects(seal("", purpose, text));
    assert.equal(await openSealed("", purpose, "abc"), null);
  });
});
