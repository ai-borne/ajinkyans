import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { glanceDisplayRows, selectableDisplayPhotos } from "./display-urls.ts";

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

  it("signs a clear display object and skips a quarantined, deleted, or master row", () => {
    const clear = "44444444-4444-4444-8444-444444444444";
    const held = "55555555-5555-4555-8555-555555555555";
    const removed = "66666666-6666-4666-8666-666666666666";
    const selected = glanceDisplayRows(
      [clear, held, removed, mismatched],
      [
        { id: clear, display_key: `photos/${clear}/display.webp`, moderation_status: "clear", deleted_at: null },
        { id: held, display_key: `photos/${held}/display.webp`, moderation_status: "quarantined", deleted_at: null },
        { id: removed, display_key: `photos/${removed}/display.webp`, moderation_status: "clear", deleted_at: "2024-01-01T00:00:00Z" },
        { id: mismatched, display_key: `photos/${mismatched}/master.webp`, moderation_status: "clear", deleted_at: null },
      ],
    );
    assert.deepEqual(selected, [{ id: clear, key: `photos/${clear}/display.webp` }]);
    assert.equal(JSON.stringify(selected).includes("master"), false);
  });

  it("refuses a row whose display key is not photos/{id}/display.webp", () => {
    const selected = selectableDisplayPhotos([{ id: mismatched }].map((row) => row.id), [
      { id: mismatched, display_key: `photos/${mismatched}/master.webp` },
    ]);
    assert.deepEqual(selected, []);
  });
});
