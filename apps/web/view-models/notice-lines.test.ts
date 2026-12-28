import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NOTICE_KINDS } from "@ajinkyans/core";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { noticeLines } from "./notice-lines.ts";

const liker = "22222222-2222-4222-8222-222222222222";
const kept = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const removed = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

// A notice as the bell's one call gives it: with its actor's name and whether its photograph can still be opened.
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: NOTICE_KINDS.like as string,
  photo_id: kept as string | null,
  actor_id: liker as string | null,
  school_number: null as string | null,
  read_at: null as string | null,
  actor_username: "Meera" as string | null,
  photo_openable: true as boolean | null,
  ...over,
});

describe("noticeLines", () => {
  it("gives a like notice the liker's name and a link to the photograph", () => {
    assert.deepEqual(noticeLines([row("n1")]), [
      { id: "n1", kind: NOTICE_KINDS.like, actorName: "Meera", href: `/photo/${kept}`, unread: true },
    ]);
  });

  it("gives a tag notice the tagger's name, or none when it cannot be read, and marks a read notice as read", () => {
    const tag = { kind: NOTICE_KINDS.tag, school_number: "1204", read_at: "2026-12-01T00:00:00Z" };
    const [line, nameless] = noticeLines([row("n2", { ...tag, actor_username: "Anil" }), row("n5", { ...tag, actor_id: null, actor_username: null })]);
    assert.equal(line?.kind, NOTICE_KINDS.tag);
    assert.equal(line?.actorName, "Anil");
    assert.equal(nameless?.actorName, null);
    assert.equal(line?.unread, false);
  });

  it("shows a removed photograph's notice without a link, and one with no photograph too", () => {
    const lines = noticeLines([row("n3", { photo_id: removed, photo_openable: false }), row("n4", { photo_id: null, photo_openable: null })]);
    assert.deepEqual(lines.map((line) => line.href), [null, null]);
  });

  it("keeps the link while it is not known whether the photograph opens, so nothing is hidden by a guess", () => {
    assert.equal(noticeLines([row("n5", { photo_id: removed, photo_openable: null })])[0]?.href, `/photo/${removed}`);
  });

  it("has no name when the liker's name is not known", () => {
    assert.equal(noticeLines([row("n7", { actor_username: null })])[0]?.actorName, null);
  });

  it("keeps the order it was given", () => {
    assert.deepEqual(noticeLines([row("b"), row("a"), row("c")]).map((line) => line.id), ["b", "a", "c"]);
  });

  it("sends both report notices to Review, never to the photograph, whether or not it can be opened, and names nobody", () => {
    for (const kind of [NOTICE_KINDS.report, NOTICE_KINDS.reportHold]) {
      for (const openable of [true, false, null]) {
        const [line] = noticeLines([row("r1", { kind, actor_id: null, actor_username: null, photo_id: removed, photo_openable: openable })]);
        assert.equal(line?.href, MEMBER_PATHS.review);
        assert.equal(line?.actorName, null);
      }
    }
  });
});
