import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { uploadMessagePlace } from "./upload-message.ts";

describe("where a message about how an upload went comes", () => {
  it("is the bottom, off the new photographs at the top of the page", () => {
    assert.deepEqual(uploadMessagePlace(false), { position: "bottom-center" });
  });

  it("is with all other messages while the upload sheet is open, whose Post and Retry are at the bottom", () => {
    assert.deepEqual(uploadMessagePlace(true), {});
  });
});
