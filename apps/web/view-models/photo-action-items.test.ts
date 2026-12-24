import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoActionItems } from "./photo-action-items.ts";

describe("the action row's items", () => {
  it("is exactly Like, Share and Report, in that order, on someone else's photograph", () => {
    assert.deepEqual(photoActionItems({ held: false, own: false }), ["like", "share", "report"]);
  });

  it("has no Report on the member's own photograph", () => {
    assert.deepEqual(photoActionItems({ held: false, own: true }), ["like", "share"]);
  });

  it("is only Like and Share under a photograph in the list, whose Report is in the viewer", () => {
    for (const own of [false, true]) assert.deepEqual(photoActionItems({ held: false, own, inList: true }), ["like", "share"]);
    assert.deepEqual(photoActionItems({ held: true, own: false, inList: true }), []);
  });

  it("is empty on a held photograph, whoever uploaded it", () => {
    for (const own of [false, true]) assert.deepEqual(photoActionItems({ held: true, own }), []);
  });
});
