import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NOTICE_KINDS } from "@ajinkyans/core";
import { SHOWN_NOTICE_KINDS, isReportNotice, isShownNotice, shownNotices } from "./notice-kinds.ts";

const row = (id: string, kind: string) => ({ id, kind });

describe("notice kinds the app knows how to word", () => {
  it("shows tag and like notices, and the two report notices admins get (Phase 9 words them)", () => {
    assert.deepEqual(SHOWN_NOTICE_KINDS, [NOTICE_KINDS.tag, NOTICE_KINDS.like, NOTICE_KINDS.report, NOTICE_KINDS.reportHold]);
    for (const kind of Object.values(NOTICE_KINDS)) assert.equal(isShownNotice(kind), true);
  });

  it("skips any kind it does not know", () => {
    for (const kind of ["", "PHOTO_TAG", "PHOTO_LIKE", "PHOTO_REPORT", "photo_report_holds"]) assert.equal(isShownNotice(kind), false);
  });

  it("knows which kinds are about reports, which only admins get and which open Review", () => {
    assert.equal(isReportNotice(NOTICE_KINDS.report), true);
    assert.equal(isReportNotice(NOTICE_KINDS.reportHold), true);
    for (const kind of [NOTICE_KINDS.tag, NOTICE_KINDS.like, "", "photo_report_holds"]) assert.equal(isReportNotice(kind), false);
  });

  it("keeps only the rows it can word, in their order", () => {
    const rows = [row("a", NOTICE_KINDS.like), row("b", NOTICE_KINDS.tag), row("c", NOTICE_KINDS.report), row("x", "unknown"), row("e", NOTICE_KINDS.reportHold), row("d", NOTICE_KINDS.tag)];
    assert.deepEqual(shownNotices(rows).map((kept) => kept.id), ["a", "b", "c", "e", "d"]);
  });
});
