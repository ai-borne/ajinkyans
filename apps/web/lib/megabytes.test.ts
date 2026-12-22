import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_COPY_BYTES, MAX_SHRINK_SOURCE_BYTES } from "@ajinkyans/core";
import { megabytes } from "./megabytes.ts";

describe("megabytes", () => {
  it("turns byte limits into the whole numbers shown in messages", () => {
    assert.equal(megabytes(MAX_COPY_BYTES.master), 4);
    assert.equal(megabytes(MAX_SHRINK_SOURCE_BYTES), 100);
    assert.equal(megabytes(0), 0);
  });
});
