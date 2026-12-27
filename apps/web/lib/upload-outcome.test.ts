import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { acceptedUploadDecision, finishedUpload, readUploadReply, uploadNews, uploadOutcome } from "./upload-outcome.ts";

const clearId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";

describe("upload outcome", () => {
  it("states both facts for a mixed batch and opens the archive", () => {
    const outcome = uploadOutcome([{ moderation: "clear" }, { moderation: "quarantined" }]);
    assert.deepEqual(outcome.sentences, [
      "Photograph added. It is in the archive.",
      "Photograph added. You can see it now. Your batch can see it once an admin approves it.",
    ]);
    assert.equal(outcome.sentences[0], copy.upload.addedArchive);
    assert.equal(outcome.sentences[1], copy.upload.addedHeld);
    assert.equal(outcome.path, "/archive");
    assert.equal(outcome.path.startsWith("/photo/"), false);

    const reversed = uploadOutcome([{ moderation: "quarantined" }, { moderation: "clear" }]);
    assert.deepEqual(reversed.sentences, outcome.sentences);
    assert.equal(reversed.path, "/archive");

    const counted = uploadOutcome([
      { moderation: "clear" },
      { moderation: "clear" },
      { moderation: "quarantined" },
    ]);
    assert.deepEqual(counted.sentences, [
      "2 photographs added. They are in the archive.",
      "Photograph added. You can see it now. Your batch can see it once an admin approves it.",
    ]);
    assert.equal(counted.sentences[0], copy.upload.addedManyArchive(2));
    assert.equal(counted.path, "/archive");
  });

  it("tells the member a held photograph is theirs to see now, and does not promise that others can see it", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }]);
    assert.deepEqual(one.sentences, [copy.upload.addedHeld]);
    assert.equal(one.sentences.join(" ").includes("archive"), false);
    assert.equal(one.sentences.join(" ").includes("visible"), false);
    assert.match(one.sentences.join(" "), /once an admin approves/);
    assert.equal(one.shareCount, 0);

    const many = uploadOutcome([
      { moderation: "quarantined" },
      { moderation: "quarantined" },
    ]);
    assert.deepEqual(many.sentences, [copy.upload.addedManyHeld(2)]);
    assert.match(many.sentences.join(" "), /You can see them now/);
    assert.equal(many.shareCount, 0);

    const none = uploadOutcome([]);
    assert.deepEqual(none.sentences, []);
    assert.equal(none.path, null);
  });

  it("opens a held photograph for the member who added it, so the excitement has somewhere to go", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }]);
    assert.equal(one.path, `/photo/${clearId}`);
    const many = uploadOutcome([
      { id: clearId, moderation: "quarantined" },
      { id: secondId, moderation: "quarantined" },
    ]);
    assert.equal(many.path, "/archive");
    assert.equal(uploadOutcome([{ moderation: "quarantined" }]).path, "/archive");
  });

  it("opens one clear photograph and sends a clear batch to the archive", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "clear" }]);
    assert.deepEqual(one.sentences, [copy.upload.addedArchive]);
    assert.equal(one.sentences[0], "Photograph added. It is in the archive.");
    assert.equal(one.path, `/photo/${clearId}`);

    const batch = uploadOutcome([
      { id: clearId, moderation: "clear" },
      { id: secondId, moderation: "clear" },
    ]);
    assert.deepEqual(batch.sentences, [copy.upload.addedManyArchive(2)]);
    assert.equal(batch.sentences[0], "2 photographs added. They are in the archive.");
    assert.equal(batch.path, "/archive");

    const unnamed = uploadOutcome([{ moderation: "clear" }]);
    assert.equal(unnamed.path, "/archive");
  });

  it("counts only clear photographs as ready to share", () => {
    assert.equal(uploadOutcome([]).shareCount, 0);
    assert.equal(uploadOutcome([{ moderation: "quarantined" }]).shareCount, 0);
    assert.equal(uploadOutcome([{ id: clearId, moderation: "clear" }]).shareCount, 1);
    const mixed = uploadOutcome([
      { id: clearId, moderation: "clear" },
      { id: secondId, moderation: "clear" },
      { moderation: "quarantined" },
    ]);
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
  const input = { rawBatchYear: "1978", origin: "https://ajinkyans.com" };

  it("offers the batch share only for photographs that passed the photo check", () => {
    const clear = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "clear" }], input);
    assert.ok(clear.shareLink?.startsWith("https://wa.me/?text="));
    assert.match(decodeURIComponent(clear.shareLink ?? ""), /2 photographs/);

    const mixed = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "quarantined" }], input);
    assert.match(decodeURIComponent(mixed.shareLink ?? ""), /a photograph/);
    assert.doesNotMatch(decodeURIComponent(mixed.shareLink ?? ""), /2 photographs/);

    const held = finishedUpload([{ id: clearId, moderation: "quarantined" }], input);
    assert.equal(held.shareLink, null);
    assert.deepEqual(held.sentences, [copy.upload.addedHeld]);
    assert.equal(held.path, `/photo/${clearId}`);
  });

  it("carries the sentences and the page to open, as the outcome has them", () => {
    const one = finishedUpload([{ id: clearId, moderation: "clear" }], input);
    assert.deepEqual(one.sentences, [copy.upload.addedArchive]);
    assert.equal(one.path, `/photo/${clearId}`);
    const many = finishedUpload([{ id: clearId, moderation: "clear" }, { id: secondId, moderation: "clear" }], input);
    assert.equal(many.path, "/archive");
  });

  it("says how many could not be added, after the ones that were", () => {
    const added = [{ id: clearId, moderation: "clear" as const }];
    assert.deepEqual(finishedUpload(added, input, 1).sentences, [copy.upload.addedArchive, copy.upload.leftOut(1)]);
    assert.deepEqual(finishedUpload(added, input, 0).sentences, [copy.upload.addedArchive]);
  });

  it("offers nothing to share when the site address is not a plain web address", () => {
    const bad = finishedUpload([{ id: clearId, moderation: "clear" }], { rawBatchYear: "1978", origin: "javascript:alert(1)" });
    assert.equal(bad.shareLink, null);
  });
});

describe("the short words for the message at the end, with the sheet closed", () => {
  const clear = { moderation: "clear" as const };
  const held = { moderation: "quarantined" as const };
  const many = <T>(one: T, count: number) => Array.from({ length: count }, () => one);

  it("are one short line for photographs everybody can see, and leave the archive to View", () => {
    assert.deepEqual(uploadNews([clear]), ["Photograph added"]);
    assert.deepEqual(uploadNews(many(clear, 20)), ["20\u00a0photographs added"]);
  });

  it("still say who has to approve a held photograph before the batch can see it", () => {
    assert.deepEqual(uploadNews([held]), ["Photograph added. Your batch can see it once an admin approves it."]);
    assert.deepEqual(uploadNews(many(held, 3)), ["3 photographs added. Your batch can see them once an admin approves them."]);
  });

  it("count the held ones apart from those the batch can see already", () => {
    assert.deepEqual(uploadNews([...many(clear, 12), ...many(held, 8)]), ["12\u00a0photographs added.", "Your batch can see 8 more once an admin approves them."]);
    assert.deepEqual(uploadNews([held, clear]), ["Photograph added.", "Your batch can see 1 more once an admin approves it."]);
  });

  it("say how many could not be added, last", () => {
    assert.deepEqual(uploadNews([clear], 1), ["Photograph added.", copy.upload.leftOut(1)]);
    assert.deepEqual(uploadNews([held], 2), [copy.upload.news.held, copy.upload.leftOut(2)]);
    assert.deepEqual(uploadNews([], 1), [copy.upload.leftOut(1)]);
  });

  it("come with the finished upload, beside the longer ones for the open sheet", () => {
    const done = finishedUpload([clear, held], { rawBatchYear: "1978", origin: "https://ajinkyans.com" }, 1);
    assert.deepEqual(done.news, uploadNews([clear, held], 1));
    assert.deepEqual(done.sentences, [copy.upload.addedArchive, copy.upload.addedHeld, copy.upload.leftOut(1)]);
  });
});

describe("upload reply", () => {
  it("keeps only text fields from the server's answer", () => {
    assert.deepEqual(readUploadReply({ id: clearId, moderation: "clear", error: "No", sexual: 0.9, extra: { a: 1 } }), {
      id: clearId,
      moderation: "clear",
      error: "No",
    });
    assert.deepEqual(readUploadReply({ error: "No", reason: "details" }), { error: "No", reason: "details" });
    assert.deepEqual(readUploadReply({ id: 5, error: { text: "x" }, moderation: null, reason: 1 }), {});
  });

  it("reads anything that is not an object as no answer", () => {
    for (const bad of [null, undefined, "text", 7, true, [1, 2]]) assert.equal(readUploadReply(bad), null);
  });
});

describe("held sentences", () => {
  it("name an admin as the approver, in one sentence for one photograph and one for several, with no setting", () => {
    const one = uploadOutcome([{ id: clearId, moderation: "quarantined" }]);
    assert.deepEqual(one.sentences, [copy.upload.addedHeld]);
    assert.match(copy.upload.addedHeld, /once an admin approves it/);
    const many = uploadOutcome([{ moderation: "quarantined" }, { moderation: "quarantined" }]);
    assert.deepEqual(many.sentences, [copy.upload.addedManyHeld(2)]);
    assert.match(copy.upload.addedManyHeld(2), /once an admin approves them/);
    const finished = finishedUpload([{ id: clearId, moderation: "quarantined" }], { rawBatchYear: "1978", origin: "https://ajinkyans.com" });
    assert.deepEqual(finished.sentences, [copy.upload.addedHeld]);
  });
});

describe("an answer that says the school numbers were not saved", () => {
  it("is passed on only when it says exactly that", () => {
    const read = (tagsNotSaved: unknown) => acceptedUploadDecision(readUploadReply({ id: clearId, moderation: "clear", tagsNotSaved }));
    assert.deepEqual(read(true), { id: clearId, moderation: "clear", tagsNotSaved: true });
    for (const other of [false, "true", 1, null, undefined]) assert.deepEqual(read(other), { id: clearId, moderation: "clear" });
  });
});
