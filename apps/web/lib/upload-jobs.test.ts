import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UploadDetails } from "./upload-form-data.ts";
import { createUploadJobs } from "./upload-jobs.ts";

const words = (over: Partial<UploadDetails> = {}): UploadDetails => ({ batchYear: "2001", house: "", occasion: "", occasionNote: "", schoolNumbers: "", ...over });
const sportsDay = words({ batchYear: "1998", occasionNote: "Sports day" });
const left = { id: "key-from-last-time", details: sportsDay, post: { postKey: "post-from-last-time", position: "3" } };

function jobs() {
  let made = 0;
  return createUploadJobs(() => `made-${(made += 1)}`);
}

describe("what each photograph is sent as", () => {
  it("gives chosen photographs one post, a place each, and a key of their own that every try has", () => {
    const upload = jobs();
    upload.begin(words(), ["a", "b"]);
    const [a, b] = [upload.of("a"), upload.of("b")];
    assert.equal(a.post.postKey, b.post.postKey);
    assert.deepEqual([a.post.position, b.post.position], ["0", "1"]);
    assert.notEqual(a.uploadKey, b.uploadKey);
    assert.deepEqual(a.details, words());
    upload.begin(words(), ["b"]);
    assert.deepEqual(upload.of("b"), b);
  });

  it("sends one kept from an earlier visit with its own key, words and post, so it joins the right one", () => {
    const upload = jobs();
    upload.restore(left);
    upload.begin(null, [left.id]);
    assert.deepEqual(upload.of(left.id), { uploadKey: left.id, details: left.details, post: left.post });
  });

  it("keeps two earlier posts apart", () => {
    const upload = jobs();
    const other = { id: "another", details: words(), post: { postKey: "another-post", position: "0" } };
    upload.restore(left);
    upload.restore(other);
    upload.begin(null, [left.id, other.id]);
    assert.equal(upload.of(left.id).post.postKey, left.post.postKey);
    assert.equal(upload.of(other.id).post.postKey, other.post.postKey);
  });

  it("leaves them so when the member tries again without touching the words, and puts photographs chosen since in a new post", () => {
    const upload = jobs();
    upload.restore(left);
    upload.begin(null, [left.id]);
    upload.begin(upload.words()!, [left.id, "new"]);
    assert.deepEqual(upload.of(left.id).post, left.post);
    assert.notEqual(upload.of("new").post.postKey, left.post.postKey);
    assert.deepEqual(upload.of("new").details, sportsDay);
  });

  it("puts it in a new post when the member changed the words, and keeps its key, so it is still saved once", () => {
    const upload = jobs();
    upload.restore(left);
    const changed = { ...sportsDay, occasionNote: "Annual day" };
    upload.begin(changed, [left.id]);
    assert.notEqual(upload.of(left.id).post.postKey, left.post.postKey);
    assert.deepEqual(upload.of(left.id).details, changed);
    assert.equal(upload.of(left.id).uploadKey, left.id);
  });

  it("knows the words to show again: the last that were sent, or those of what was kept", () => {
    const upload = jobs();
    assert.equal(upload.words(), null);
    upload.restore(left);
    assert.deepEqual(upload.words(), sportsDay);
    upload.begin(words(), ["a"]);
    assert.deepEqual(upload.words(), words());
    upload.clear();
    assert.equal(upload.words(), null);
  });

  it("names the batch only when all of them are of one", () => {
    const upload = jobs();
    upload.restore(left);
    upload.begin(null, [left.id]);
    assert.equal(upload.batchYear([left.id]), "1998");
    upload.restore({ ...left, id: "b", details: words({ batchYear: "2001" }) });
    assert.equal(upload.batchYear([left.id, "b"]), "");
    assert.equal(upload.batchYear([]), "");
  });

  it("forgets a photograph that was taken out", () => {
    const upload = jobs();
    upload.begin(words(), ["a"]);
    const { uploadKey } = upload.of("a");
    upload.forget("a");
    upload.begin(words(), ["a"]);
    assert.notEqual(upload.of("a").uploadKey, uploadKey);
  });
});
