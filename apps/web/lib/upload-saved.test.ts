import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy.ts";
import { uploadSavedCopy } from "./upload-saved.ts";

describe("upload saved copy", () => {
  it("says one photograph stays held", () => {
    assert.equal(
      uploadSavedCopy(1),
      "Photograph added. It stays held until a captain or an admin allows it.",
    );
  });

  it("says several photographs stay held", () => {
    assert.equal(
      uploadSavedCopy(2),
      "2 photographs added. They stay held until a captain or an admin allows it.",
    );
  });

  it("leaves the row status as the short added sentence", () => {
    assert.equal(copy.upload.added, "Photograph added");
  });
});
