import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { cardId, photoCard } from "../screen-test/photo-card.ts";
import { familyPhotoWords, memberPhotoWords } from "./photo-words.ts";

const card = (over: Parameters<typeof photoCard>[1] = {}) =>
  photoCard(cardId(1), { uploader_username: "Asha", batch_year: 1978, occasion: "sports", occasion_note: "The relay team", tagged_usernames: ["Vikram"], ...over });

describe("the words under a photograph shown whole", () => {
  it("are who posted it, its batch and its occasion in one line, then the caption", () => {
    assert.deepEqual(memberPhotoWords(card()), { byline: "Asha · Batch 1978 · Sports", caption: "The relay team" });
  });

  it("leave out what is not known, with no stray dots", () => {
    assert.deepEqual(memberPhotoWords(card({ batch_year: null, occasion: null, occasion_note: "  " })), { byline: "Asha", caption: null });
    assert.deepEqual(memberPhotoWords(card({ uploader_username: "" })).byline, `${copy.photo.anonymous} · Batch 1978 · Sports`);
  });

  it("never name a member to a family visitor, not even to say that nobody is named", () => {
    const words = familyPhotoWords(card());
    assert.deepEqual(words, { byline: "Batch 1978 · Sports", caption: "The relay team" });
    assert.doesNotMatch(JSON.stringify([words, familyPhotoWords(card({ uploader_username: "" }))]), new RegExp(`Asha|Vikram|1001|${copy.photo.anonymous}`));
  });

  it("are no line at all for a family visitor when nothing is known", () => {
    assert.deepEqual(familyPhotoWords(card({ batch_year: null, occasion: null, occasion_note: null })), { byline: "", caption: null });
  });
});
