import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { createUploadPlan } from "./upload-plan.ts";

const details = { batchYear: "2001", house: "", occasion: "sports", occasionNote: "After the match", schoolNumbers: "" };
const ids = (count: number, from = 0) => Array.from({ length: count }, (_, index) => `${from + index}:a.jpg`);

function plan() {
  let made = 0;
  return createUploadPlan(() => `key ${(made += 1)}`);
}

describe("the post an upload makes", () => {
  it("is one for the whole upload, with the photographs in the order they were chosen", () => {
    const upload = plan();
    upload.begin(details, ids(3));
    assert.deepEqual(ids(3).map(upload.fieldsFor), [0, 1, 2].map((place) => ({ postKey: "key 1", position: String(place) })));
  });

  it("is the same one on a retry, where a photograph keeps its place and one added since goes last", () => {
    const upload = plan();
    upload.begin(details, ids(3));
    upload.begin(details, ["1:a.jpg", "3:a.jpg"]);
    assert.deepEqual(upload.fieldsFor("1:a.jpg"), { postKey: "key 1", position: "1" });
    assert.deepEqual(upload.fieldsFor("3:a.jpg"), { postKey: "key 1", position: "3" });
  });

  it("is a new one when the member changes the words before a retry, since a post says its words once", () => {
    const upload = plan();
    upload.begin(details, ids(2));
    upload.begin({ ...details, occasionNote: "Before the match" }, ["1:a.jpg"]);
    assert.deepEqual(upload.fieldsFor("1:a.jpg"), { postKey: "key 2", position: "0" });
  });

  it("never asks for more photographs in a post than one holds: what would not fit is a new post", () => {
    const upload = plan();
    upload.begin(details, ids(MAX_PHOTOS_PER_POST));
    assert.equal(upload.fieldsFor(`${MAX_PHOTOS_PER_POST - 1}:a.jpg`).position, String(MAX_PHOTOS_PER_POST - 1));
    upload.begin(details, ids(1, MAX_PHOTOS_PER_POST));
    assert.deepEqual(upload.fieldsFor(`${MAX_PHOTOS_PER_POST}:a.jpg`), { postKey: "key 2", position: "0" });
  });

  it("is a new one for the next upload, even with the same words", () => {
    const upload = plan();
    upload.begin(details, ids(1));
    upload.clear();
    upload.begin(details, ids(1, 1));
    assert.deepEqual(upload.fieldsFor("1:a.jpg"), { postKey: "key 2", position: "0" });
  });
});
