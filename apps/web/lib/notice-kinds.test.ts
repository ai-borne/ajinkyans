import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NOTICE_KINDS } from "@ajinkyans/core";
import { SHOWN_NOTICE_KINDS, isShownNotice, shownNotices } from "./notice-kinds.ts";

const row = (id: string, kind: string) => ({ id, kind });

describe("notice kinds the app knows how to word", () => {
  it("shows tag notices", () => {
    assert.deepEqual(SHOWN_NOTICE_KINDS, [NOTICE_KINDS.tag]);
    assert.equal(isShownNotice(NOTICE_KINDS.tag), true);
  });

  it("skips like notices until their screen phase, and any kind it does not know", () => {
    for (const kind of [NOTICE_KINDS.like, "photo_report", "", "PHOTO_TAG"]) assert.equal(isShownNotice(kind), false);
  });

  it("keeps only the rows it can word, in their order", () => {
    const rows = [row("a", NOTICE_KINDS.like), row("b", NOTICE_KINDS.tag), row("c", "photo_report"), row("d", NOTICE_KINDS.tag)];
    assert.deepEqual(shownNotices(rows).map((kept) => kept.id), ["b", "d"]);
  });
});
