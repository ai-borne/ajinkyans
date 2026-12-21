import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { etagMatches, resolveImageKey } from "./photo-image.ts";
import { legacyDisplayKey, legacyMasterKey, photoObjectKeys } from "./r2.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const other = "11111111-2222-4333-8444-555555555555";
const keys = photoObjectKeys(id);
const newRow = { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master };
const oldRow = { display_key: legacyDisplayKey(id), thumb_key: null, master_key: keys.master };

describe("choosing the stored file for a copy of a photograph", () => {
  it("serves each copy of a new photograph from the key built from its id", () => {
    assert.deepEqual(resolveImageKey(id, "thumb", newRow), { key: keys.thumb, standIn: false });
    assert.deepEqual(resolveImageKey(id, "display", newRow), { key: keys.display, standIn: false });
    assert.deepEqual(resolveImageKey(id, "master", newRow), { key: keys.master, standIn: false });
  });

  it("still serves the lossless display file of a photograph saved before the JPEG copies", () => {
    assert.deepEqual(resolveImageKey(id, "display", oldRow), { key: legacyDisplayKey(id), standIn: false });
    assert.deepEqual(resolveImageKey(id, "master", oldRow), { key: keys.master, standIn: false });
  });

  it("still serves the lossless WebP master of a photograph saved before the JPEG master, and only that one or the JPEG one", () => {
    const legacy = { ...newRow, master_key: legacyMasterKey(id) };
    assert.deepEqual(resolveImageKey(id, "master", legacy), { key: legacyMasterKey(id), standIn: false });
    assert.equal(resolveImageKey(id, "master", { ...newRow, master_key: `photos/${id}/master.png` }), null);
    assert.equal(resolveImageKey(id, "master", { ...newRow, master_key: legacyMasterKey(other) }), null);
  });

  it("shows the display file in a thumbnail's place until the thumbnail exists, and says so", () => {
    assert.deepEqual(resolveImageKey(id, "thumb", oldRow), { key: legacyDisplayKey(id), standIn: true });
    assert.deepEqual(
      resolveImageKey(id, "thumb", { ...newRow, thumb_key: null }),
      { key: keys.display, standIn: true },
    );
  });

  it("never serves a key that was not built from this photograph's id", () => {
    const foreign = photoObjectKeys(other);
    assert.equal(resolveImageKey(id, "thumb", { ...newRow, thumb_key: foreign.thumb }), null);
    assert.equal(resolveImageKey(id, "display", { ...newRow, display_key: foreign.display }), null);
    assert.equal(resolveImageKey(id, "master", { ...newRow, master_key: foreign.master }), null);
    assert.equal(resolveImageKey(id, "master", { ...newRow, master_key: "photos/../secret.webp" }), null);
    assert.equal(resolveImageKey(id, "display", { ...newRow, display_key: `photos/${id}/display.html` }), null);
  });

  it("does not use a stand-in when the stored thumbnail key is wrong", () => {
    assert.equal(resolveImageKey(id, "thumb", { ...newRow, thumb_key: `photos/${id}/thumb.html` }), null);
  });
});

describe("matching the tag a browser sends back", () => {
  it("matches the same tag, in any quoting the browser uses", () => {
    assert.equal(etagMatches('"abc"', '"abc"'), true);
    assert.equal(etagMatches('W/"abc"', '"abc"'), true);
    assert.equal(etagMatches('"abc"', 'W/"abc"'), true);
    assert.equal(etagMatches('"x", "abc" ,"y"', '"abc"'), true);
    assert.equal(etagMatches("*", '"abc"'), true);
  });

  it("matches the unquoted tag some stores give, so the browser's quoted copy still matches", () => {
    assert.equal(etagMatches('"abc"', "abc"), true);
  });

  it("does not match a different tag, an empty one, or no header", () => {
    assert.equal(etagMatches('"abd"', '"abc"'), false);
    assert.equal(etagMatches("", '"abc"'), false);
    assert.equal(etagMatches(null, '"abc"'), false);
    assert.equal(etagMatches('"abc"', ""), false);
  });
});
