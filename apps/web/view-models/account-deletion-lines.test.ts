import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { deletionLines } from "./account-deletion-lines.ts";

const words = copy.settings.deleteAccount;

describe("what the delete sheet says will go", () => {
  it("names the photographs first, then the likes, then the family links, with the database's counts", () => {
    assert.deepEqual(deletionLines({ photographs: 3, likes: 12, links: 1, lastAdmin: false }), [
      words.photographs(3),
      words.likes(12),
      words.links(1),
    ]);
  });

  it("counts in words that read right for one and for many", () => {
    assert.equal(words.photographs(1), "1 photograph you posted, with its tags and likes");
    assert.equal(words.photographs(2), "2 photographs you posted, with their tags and likes");
    assert.equal(words.likes(1), "1 like you gave");
    assert.equal(words.likes(0), "0 likes you gave");
    assert.equal(words.links(1), "1 family link that still works");
    assert.equal(words.links(5), "5 family links that still work");
  });
});
