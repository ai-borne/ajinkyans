import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectableDisplayPhotos } from "./display-urls.ts";

const visible = "11111111-1111-4111-8111-111111111111";
const hidden = "22222222-2222-4222-8222-222222222222";
const mismatched = "33333333-3333-4333-8333-333333333333";

describe("display url batch", () => {
  it("returns the canonical display object only for rows the caller can select", () => {
    const selected = selectableDisplayPhotos(
      [visible, hidden, visible],
      [
        {
          id: visible,
          display_key: `photos/${visible}/display.webp`,
        },
        {
          id: mismatched,
          display_key: "photos/elsewhere/display.webp",
        },
      ],
    );
    assert.deepEqual(selected, [{ id: visible, key: `photos/${visible}/display.webp` }]);
    assert.equal(JSON.stringify(selected).includes("master"), false);
  });

  it("refuses a row whose display key is not photos/{id}/display.webp", () => {
    const selected = selectableDisplayPhotos([{ id: mismatched }].map((row) => row.id), [
      { id: mismatched, display_key: `photos/${mismatched}/master.webp` },
    ]);
    assert.deepEqual(selected, []);
  });
});
