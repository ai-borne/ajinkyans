import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "./copy/index.ts";
import { reviewerWords } from "./reviewers.ts";

describe("who is named as the reviewer", () => {
  it("names a captain or an admin while captain review is on, and an admin alone while it is off", () => {
    assert.equal(reviewerWords(true), "a captain or an admin");
    assert.equal(reviewerWords(false), "an admin");
  });
});

describe("sentences that name the reviewer follow the setting", () => {
  it("tells the uploader who approves, in both states", () => {
    assert.equal(copy.upload.addedHeld(true), "Photograph added. You can see it now. Your batch can see it once a captain or an admin approves it.");
    assert.equal(copy.upload.addedHeld(false), "Photograph added. You can see it now. Your batch can see it once an admin approves it.");
    assert.equal(copy.upload.addedManyHeld(2, true), "2 photographs added. You can see them now. Your batch can see them once a captain or an admin approves them.");
    assert.equal(copy.upload.addedManyHeld(2, false), "2 photographs added. You can see them now. Your batch can see them once an admin approves them.");
  });

  it("says on the photograph's page who can see it and who approves it", () => {
    assert.match(copy.photo.waiting(true), /until a captain or an admin approves it\.$/);
    assert.match(copy.photo.waiting(false), /until an admin approves it\.$/);
    for (const on of [true, false]) assert.match(copy.photo.waiting(on), /^Only the uploader, the captains and the admins can see this photograph/);
  });

  it("says on the review page who allows a held photograph", () => {
    assert.equal(copy.review.lede(true), "A photograph stays held until a captain or an admin allows it.");
    assert.equal(copy.review.lede(false), "A photograph stays held until an admin allows it.");
  });

  it("never mentions a captain approving anything while the setting is off", () => {
    for (const sentence of [copy.upload.addedHeld(false), copy.upload.addedManyHeld(3, false), copy.photo.waiting(false).split("until")[1] ?? "", copy.review.lede(false)]) {
      assert.doesNotMatch(sentence, /captain/i, sentence);
    }
  });
});
