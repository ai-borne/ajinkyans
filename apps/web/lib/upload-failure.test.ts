import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apiErrors } from "../content/api.ts";
import { copy } from "../content/copy/index.ts";
import { REFUSAL, UploadFailure, asUploadFailure, refusedUpload } from "./upload-failure.ts";

const kindOf = (status: number, reply: { error?: string; reason?: string } | null) => refusedUpload(status, reply).kind;

describe("sorting what went wrong with an upload", () => {
  it("tries again when the server had trouble, or somebody between it and the phone answered in its place", () => {
    for (const status of [500, 502, 503, 504, 520, 408]) assert.equal(kindOf(status, null), "tryAgain", String(status));
    assert.equal(kindOf(503, { error: apiErrors.storage }), "tryAgain");
    // The app always says why it refuses. A refusal with no words came from something else, such as a hotel's sign-in page.
    for (const status of [400, 403, 404]) assert.equal(kindOf(status, null), "tryAgain", String(status));
  });

  it("tries again when the answer cannot be read: the photograph may be saved, and its key finds it", () => {
    assert.equal(kindOf(200, null), "tryAgain");
  });

  it("asks for a check when that is all that stands in the way, whatever the status: a server from before Phase 17 says 403", () => {
    for (const status of [429, 403]) assert.equal(kindOf(status, { error: apiErrors.uploadNeedsCheck, reason: REFUSAL.botCheck }), "check");
  });

  it("waits, for the clock or for the member, when sending the same thing at once would be refused the same way", () => {
    assert.equal(kindOf(429, { error: apiErrors.burst }), "wait");
    assert.equal(kindOf(429, null), "wait");
    assert.equal(kindOf(400, { error: apiErrors.checkDetails, reason: REFUSAL.details }), "wait");
    assert.equal(kindOf(409, { error: apiErrors.accountLeaving, reason: REFUSAL.leaving }), "wait");
  });

  it("asks a member whose session has ended to sign in, in words that say so", () => {
    const failure = refusedUpload(401, { error: "Sign in" });
    assert.deepEqual([failure.kind, failure.message], ["signIn", copy.upload.signedOut]);
  });

  it("cannot work when the app refuses this photograph or this member", () => {
    for (const error of [apiErrors.badImage, apiErrors.tooLarge, apiErrors.postGone, apiErrors.postFull, apiErrors.outdatedPage]) assert.equal(kindOf(400, { error }), "cannotWork", error);
    assert.equal(kindOf(403, { error: apiErrors.vouchRequired }), "cannotWork");
    assert.equal(kindOf(413, { error: apiErrors.tooLarge }), "cannotWork");
  });

  it("says what the app said, and has words of its own when it said nothing", () => {
    assert.equal(refusedUpload(429, { error: apiErrors.burst }).message, apiErrors.burst);
    assert.equal(refusedUpload(502, null).message, copy.upload.failed);
  });

  it("takes anything unexpected for a dropped line, and never shows the member its words", () => {
    const failure = asUploadFailure(new TypeError("x is not a function"));
    assert.deepEqual([failure.kind, failure.message], ["tryAgain", copy.upload.failed]);
    const sorted = new UploadFailure("cannotWork", "why");
    assert.equal(asUploadFailure(sorted), sorted);
  });
});
