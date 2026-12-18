import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { acceptedUploadDecision, finishedUpload, readUploadReply, uploadOutcome } from "./upload-outcome.ts";

const clearId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";

describe("upload outcome", () => {
  it("states both facts for a mixed batch and opens the archive", () => {
    const outcome = uploadOutcome([{ moderation: "clear" }, { moderation: "quarantined" }], true);
    assert.deepEqual(outcome.sentences, [
      "Photograph added. It is in the archive.",
      "Photograph added. You can see it now. Your batch can see it once a captain or an admin approves it.",
    ]);
    assert.equal(outcome.sentences[0], copy.upload.addedArchive);
    assert.equal(outcome.sentences[1], copy.upload.addedHeld(true));
    assert.equal(outcome.path, "/archive");
    assert.equal(outcome.path.startsWith("/photo/"), false);

    const reversed = uploadOutcome([{ moderation: "quarantined" }, { moderation: "clear" }], true);
    assert.deepEqual(reversed.sentences, outcome.sentences);
    assert.equal(reversed.path, "/archive");

    const counted = uploadOutcome([
      { moderation: "clear" },
      { moderation: "clear" },
      { moderation: "quarantined" },
    ], true);
    assert.deepEqual(counted.sentences, [
      "2 photographs added. They are in the archive.",
      "Photograph added. You can see it now. Your batch can see it once a captain or an admin approves it.",
    ]);
    assert.equal(counted.sentences[0], copy.upload.addedManyArchive(2));
    assert.equal(counted.path, "/archive");
  });

  it("tells the member a held photograph is theirs to see now, and does not promise that others can see it", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }], true);
    assert.deepEqual(one.sentences, [copy.upload.addedHeld(true)]);
    assert.equal(one.sentences.join(" ").includes("archive"), false);
    assert.equal(one.sentences.join(" ").includes("visible"), false);
    assert.match(one.sentences.join(" "), /once a captain or an admin approves/);
    assert.equal(one.shareCount, 0);

    const many = uploadOutcome([
      { moderation: "quarantined" },
      { moderation: "quarantined" },
    ], true);
    assert.deepEqual(many.sentences, [copy.upload.addedManyHeld(2, true)]);
    assert.match(many.sentences.join(" "), /You can see them now/);
    assert.equal(many.shareCount, 0);

    const none = uploadOutcome([], true);
    assert.deepEqual(none.sentences, []);
    assert.equal(none.path, null);
  });

  it("opens a held photograph for the member who added it, so the excitement has somewhere to go", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }], true);
    assert.equal(one.path, `/photo/${clearId}`);
    const many = uploadOutcome([
      { id: clearId, moderation: "quarantined" },
      { id: secondId, moderation: "quarantined" },
    ], true);
    assert.equal(many.path, "/archive");
    assert.equal(uploadOutcome([{ moderation: "quarantined" }], true).path, "/archive");
  });

  it("opens one clear photograph and sends a clear batch to the archive", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "clear" }], true);
    assert.deepEqual(one.sentences, [copy.upload.addedArchive]);
    assert.equal(one.sentences[0], "Photograph added. It is in the archive.");
    assert.equal(one.path, `/photo/${clearId}`);

    const batch = uploadOutcome([
      { id: clearId, moderation: "clear" },
      { id: secondId, moderation: "clear" },
    ], true);
    assert.deepEqual(batch.sentences, [copy.upload.addedManyArchive(2)]);
    assert.equal(batch.sentences[0], "2 photographs added. They are in the archive.");
    assert.equal(batch.path, "/archive");

    const unnamed = uploadOutcome([{ moderation: "clear" }], true);
    assert.equal(unnamed.path, "/archive");
  });

  it("counts only clear photographs as ready to share", () => {
    assert.equal(uploadOutcome([], true).shareCount, 0);
    assert.equal(uploadOutcome([{ moderation: "quarantined" }], true).shareCount, 0);
    assert.equal(uploadOutcome([{ id: clearId, moderation: "clear" }], true).shareCount, 1);
    const mixed = uploadOutcome([
      { id: clearId, moderation: "clear" },
      { id: secondId, moderation: "clear" },
      { moderation: "quarantined" },
    ], true);
    assert.equal(mixed.shareCount, 2);
  });

  it("trusts only the decision word and treats anything else as held", () => {
    assert.deepEqual(acceptedUploadDecision({ id: clearId, moderation: "clear" }), {
      id: clearId,
      moderation: "clear",
    });
    assert.deepEqual(acceptedUploadDecision({ id: clearId, moderation: "quarantined" }), {
      id: clearId,
      moderation: "quarantined",
    });
    assert.deepEqual(acceptedUploadDecision({ id: clearId }), {
      id: clearId,
      moderation: "quarantined",
    });
    const withScore = { id: clearId, moderation: "pending", sexual: 0.1 };
    assert.deepEqual(acceptedUploadDecision(withScore), {
      id: clearId,
      moderation: "quarantined",
    });
    assert.equal(acceptedUploadDecision({ moderation: "clear" }), null);
    assert.equal(acceptedUploadDecision(null), null);
    assert.equal(JSON.stringify(acceptedUploadDecision({ id: clearId, moderation: "clear" })).includes("sexual"), false);
  });
});

describe("finished upload", () => {
  const input = { rawBatchYear: "1978", origin: "https://ajinkyans.com", captainReview: true };

  it("offers the batch share only for photographs that passed the photo check", () => {
    const clear = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "clear" }], input);
    assert.ok(clear.shareLink?.startsWith("https://wa.me/?text="));
    assert.match(decodeURIComponent(clear.shareLink ?? ""), /2 photographs/);

    const mixed = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "quarantined" }], input);
    assert.match(decodeURIComponent(mixed.shareLink ?? ""), /a photograph/);
    assert.doesNotMatch(decodeURIComponent(mixed.shareLink ?? ""), /2 photographs/);

    const held = finishedUpload([{ id: clearId, moderation: "quarantined" }], input);
    assert.equal(held.shareLink, null);
    assert.deepEqual(held.sentences, [copy.upload.addedHeld(true)]);
    assert.equal(held.path, `/photo/${clearId}`);
  });

  it("carries the sentences and the page to open, as the outcome has them", () => {
    const one = finishedUpload([{ id: clearId, moderation: "clear" }], input);
    assert.deepEqual(one.sentences, [copy.upload.addedArchive]);
    assert.equal(one.path, `/photo/${clearId}`);
    const many = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "clear" }], input);
    assert.equal(many.path, "/archive");
  });

  it("offers nothing to share when the site address is not a plain web address", () => {
    const bad = finishedUpload([{ id: clearId, moderation: "clear" }], { rawBatchYear: "1978", origin: "javascript:alert(1)", captainReview: true });
    assert.equal(bad.shareLink, null);
  });
});

describe("upload reply", () => {
  it("keeps only text fields from the server's answer", () => {
    assert.deepEqual(readUploadReply({ id: clearId, moderation: "clear", error: "No", sexual: 0.9, extra: { a: 1 } }), {
      id: clearId,
      moderation: "clear",
      error: "No",
    });
    assert.deepEqual(readUploadReply({ id: 5, error: { text: "x" }, moderation: null }), {});
  });

  it("reads anything that is not an object as no answer", () => {
    for (const bad of [null, undefined, "text", 7, true, [1, 2]]) assert.equal(readUploadReply(bad), null);
  });
});

describe("held sentences follow the captain review setting", () => {
  it("names an admin alone as the approver while captain review is off", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }], false);
    assert.deepEqual(one.sentences, [copy.upload.addedHeld(false)]);
    assert.doesNotMatch(one.sentences.join(" "), /captain/);
    const many = uploadOutcome([{ moderation: "quarantined" }, { moderation: "quarantined" }], false);
    assert.deepEqual(many.sentences, [copy.upload.addedManyHeld(2, false)]);
    const finished = finishedUpload([{ id: clearId, moderation: "quarantined" }], { rawBatchYear: "1978", origin: "https://ajinkyans.com", captainReview: false });
    assert.deepEqual(finished.sentences, [copy.upload.addedHeld(false)]);
  });

  it("leaves what is shared and where the member goes the same in both states", () => {
    for (const on of [true, false]) {
      const outcome = uploadOutcome([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "quarantined" }], on);
      assert.equal(outcome.shareCount, 1);
      assert.equal(outcome.path, "/archive");
    }
  });
});
