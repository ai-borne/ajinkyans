import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { uploadKeyFor } from "./upload-key.ts";

describe("the upload key of a photograph", () => {
  it("is made the first time a photograph is sent and is the same on every retry", () => {
    const store = new Map<string, string>();
    let made = 0;
    const make = () => {
      made += 1;
      return randomUUID();
    };
    const first = uploadKeyFor(store, "0:a.jpg:3:1", make);
    assert.equal(uploadKeyFor(store, "0:a.jpg:3:1", make), first);
    assert.equal(uploadKeyFor(store, "0:a.jpg:3:1", make), first);
    assert.equal(made, 1);
  });

  it("is different for each photograph", () => {
    const store = new Map<string, string>();
    const a = uploadKeyFor(store, "0:a.jpg:3:1", randomUUID);
    const b = uploadKeyFor(store, "1:b.jpg:3:1", randomUUID);
    assert.notEqual(a, b);
  });

  it("is new for a photograph that was removed and chosen again", () => {
    const store = new Map<string, string>();
    const before = uploadKeyFor(store, "0:a.jpg:3:1", randomUUID);
    store.delete("0:a.jpg:3:1");
    assert.notEqual(uploadKeyFor(store, "0:a.jpg:3:1", randomUUID), before);
  });
});
