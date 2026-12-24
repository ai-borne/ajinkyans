import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { cardId, photoCard } from "../screen-test/photo-card.ts";
import { postOf } from "../screen-test/photo-post.ts";
import { TILE_SIZE, memberImages, sharedImages } from "./photo-images.ts";
import { familyPostWords, memberPostWords, postCardModel, taggedLine } from "./post-card.ts";

const cards = [
  photoCard(cardId(1), { width: 1800, height: 2400, capture_year: 1976, tagged_usernames: ["Anil"] }),
  photoCard(cardId(2), { capture_year: 1977, tagged_usernames: ["Suresh", "Anil"], held: true }),
];
const post = postOf(cards, { uploader_username: "Ravi Kadam", batch_year: 1978, occasion: "sports", caption: "The relay team" });

describe("the words around a post", () => {
  it("are who and which batch, then what and the year of the photograph on the screen, then the caption and who is in it, each once", () => {
    const words = memberPostWords(post, cards[0]!);
    assert.deepEqual(words, {
      avatar: { initials: "RK", tone: words.avatar!.tone },
      header: "Ravi Kadam · Batch 1978",
      detail: "Sports · 1976",
      caption: "The relay team",
      tagged: "With Anil and Suresh",
      byline: "Ravi Kadam · 1978",
    });
    assert.equal(memberPostWords(post, cards[1]!).detail, "Sports · 1977");
    assert.equal(memberPostWords(post, null).detail, "Sports");
  });

  it("leave out what is not known, with no stray dots", () => {
    const bare = { ...post, batch_year: null, occasion: null, caption: "  ", tagged_usernames: [] };
    const { header, detail, caption, tagged, byline } = memberPostWords(bare, { capture_year: null });
    assert.deepEqual([header, detail, caption, tagged, byline], ["Ravi Kadam", "", null, null, "Ravi Kadam"]);
    assert.equal(memberPostWords({ ...post, uploader_username: "" }, null).header, `${copy.photo.anonymous} · Batch 1978`);
  });

  it("never name a member to a family visitor, not even to say that nobody is named", () => {
    const words = familyPostWords(post, cards[0]!);
    assert.deepEqual(words, { avatar: null, header: "Batch 1978", detail: "Sports · 1976", caption: "The relay team", tagged: null, byline: "Batch 1978" });
    assert.doesNotMatch(JSON.stringify([words, familyPostWords({ ...post, uploader_username: "" }, null)]), new RegExp(`Ravi|RK|Anil|Suresh|${copy.photo.anonymous}`));
  });
});

describe("who is in a post", () => {
  it("is said with two names at the most, and never as one other", () => {
    const lines = [[], ["Anil"], ["Anil", "Suresh"], ["Anil", "Suresh", "Mira"], ["Anil", "Suresh", "Mira", "Asha"]].map(taggedLine);
    assert.deepEqual(lines, [null, "With Anil", "With Anil and Suresh", "With Anil and 2 others", "With Anil, Suresh and 2 others"]);
  });

  it("leaves out an empty name", () => {
    assert.equal(taggedLine(["", " ", "Anil"]), "With Anil");
  });
});

describe("a post's photographs side by side", () => {
  it("keep the first one's shape from the start, and a place for every one that is still to come", () => {
    const model = postCardModel({ ...post, photo_count: 4 }, memberImages);
    assert.ok(Math.abs(model.size.width / model.size.height - 1800 / 2400) < 0.01);
    assert.deepEqual(model.slides.map((slide) => slide?.id ?? null), [cardId(1), cardId(2), null, null]);
    assert.deepEqual(model.slides.map((slide) => slide?.held), [false, true, undefined, undefined]);
  });

  it("load the screen-size copy, never the original, from the addresses of whoever is looking", () => {
    assert.equal(postCardModel(post, sharedImages).slides[0]!.url, sharedImages(cards[0]!).display);
    assert.doesNotMatch(JSON.stringify(postCardModel(post, memberImages)), /\/master/);
  });

  it("have the usual box when the first one's size is not known", () => {
    assert.deepEqual(postCardModel(postOf([cards[1]!]), memberImages).size, TILE_SIZE);
  });
});
