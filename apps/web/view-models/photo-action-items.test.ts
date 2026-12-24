import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mayReport, photoActionItems } from "./photo-action-items.ts";

describe("the action row's items", () => {
  it("is exactly Like, Share and Report, in that order, on someone else's photograph", () => {
    assert.deepEqual(photoActionItems({ held: false, own: false }), ["like", "share", "report"]);
  });

  it("has no Report on the member's own photograph", () => {
    assert.deepEqual(photoActionItems({ held: false, own: true }), ["like", "share"]);
  });

  it("is only Like and Share where Report has a place of its own: in the list, and in the viewer with its menu", () => {
    for (const own of [false, true]) assert.deepEqual(photoActionItems({ held: false, own, reportElsewhere: true }), ["like", "share"]);
    assert.deepEqual(photoActionItems({ held: true, own: false, reportElsewhere: true }), []);
  });

  it("is empty on a held photograph, whoever uploaded it", () => {
    for (const own of [false, true]) assert.deepEqual(photoActionItems({ held: true, own }), []);
  });
});

describe("who may report a photograph", () => {
  it("is anyone but the member who posted it, once it is not held", () => {
    assert.equal(mayReport({ held: false, own: false }), true);
    for (const refused of [{ held: false, own: true }, { held: true, own: false }, { held: true, own: true }]) assert.equal(mayReport(refused), false);
  });
});
