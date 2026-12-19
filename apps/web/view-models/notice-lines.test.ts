import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NOTICE_KINDS } from "@ajinkyans/core";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { noticeLines } from "./notice-lines.ts";

const liker = "22222222-2222-4222-8222-222222222222";
const kept = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const removed = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: NOTICE_KINDS.like as string,
  photo_id: kept as string | null,
  actor_id: liker as string | null,
  school_number: null as string | null,
  read_at: null as string | null,
  ...over,
});

const links = { names: new Map([[liker, "Meera"]]), openable: new Set([kept]) };

describe("noticeLines", () => {
  it("gives a like notice the liker's name and a link to the photograph", () => {
    assert.deepEqual(noticeLines([row("n1")], links), [
      { id: "n1", kind: NOTICE_KINDS.like, actorName: "Meera", schoolNumber: null, href: `/photo/${kept}`, unread: true },
    ]);
  });

  it("keeps a tag notice's school number, and marks a read notice as read", () => {
    const [line] = noticeLines([row("n2", { kind: NOTICE_KINDS.tag, actor_id: null, school_number: "1204", read_at: "2026-12-01T00:00:00Z" })], links);
    assert.equal(line?.kind, NOTICE_KINDS.tag);
    assert.equal(line?.schoolNumber, "1204");
    assert.equal(line?.actorName, null);
    assert.equal(line?.unread, false);
  });

  it("shows a removed photograph's notice without a link, and one with no photograph too", () => {
    const lines = noticeLines([row("n3", { photo_id: removed }), row("n4", { photo_id: null })], links);
    assert.deepEqual(lines.map((line) => line.href), [null, null]);
  });

  it("links every photograph while it does not yet know which ones open, so nothing is hidden by a slow read", () => {
    assert.equal(noticeLines([row("n5", { photo_id: removed })], null)[0]?.href, `/photo/${removed}`);
    assert.equal(noticeLines([row("n6", { photo_id: removed })], { ...links, openable: null })[0]?.href, `/photo/${removed}`);
  });

  it("has no name when the liker's name is not known", () => {
    assert.equal(noticeLines([row("n7", { actor_id: "44444444-4444-4444-8444-444444444444" })], links)[0]?.actorName, null);
    assert.equal(noticeLines([row("n8")], null)[0]?.actorName, null);
  });

  it("keeps the order it was given", () => {
    assert.deepEqual(noticeLines([row("b"), row("a"), row("c")], links).map((line) => line.id), ["b", "a", "c"]);
  });

  it("sends both report notices to Review, never to the photograph, whether or not it can be opened, and names nobody", () => {
    for (const kind of [NOTICE_KINDS.report, NOTICE_KINDS.reportHold]) {
      for (const known of [links, null]) {
        const [line] = noticeLines([row("r1", { kind, actor_id: null, photo_id: removed })], known);
        assert.equal(line?.href, MEMBER_PATHS.review);
        assert.equal(line?.actorName, null);
      }
    }
  });
});
