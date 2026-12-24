import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHARE_LINK_HOURS, profileRoles } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { shareTargets, type ShareContext, type ShareOption } from "./share-targets.ts";

const photoId = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const updatedAt = "2026-12-01T00:00:00Z";
const roles = [...profileRoles, "", "founder"];
const ids = (options: ShareOption[]) => options.map((option) => option.id);
const membersPath = (options: ShareOption[]) => options.find((option) => option.id === "members-link")?.path;

// Sunil's decisions of 20 December 2026: a photograph is sent as itself; only a batch gets a family link; there is no
// family link for the whole archive or for a member's own photographs.
describe("share targets", () => {
  it("sends a photograph itself first, then offers its members page; no family link", () => {
    const options = shareTargets({ kind: "photo", photoId, updatedAt }, { role: "alumnus" });
    assert.deepEqual(ids(options), ["send-photo", "members-link"]);
    assert.equal(membersPath(options), `/photo/${photoId}`);
    const send = options.find((option) => option.id === "send-photo");
    assert.deepEqual(send?.id === "send-photo" ? send.photo : null, { photoId, updatedAt });
  });

  it("offers a batch's members page, its family link and telling the batch on WhatsApp, each for that year", () => {
    const options = shareTargets({ kind: "batch", year: 1978 }, { role: "alumnus" });
    assert.deepEqual(ids(options), ["members-link", "family-link", "whatsapp-batch"]);
    assert.equal(membersPath(options), "/batch/1978");
    for (const option of options) {
      if (option.id === "family-link" || option.id === "whatsapp-batch") assert.equal(option.year, 1978, option.id);
    }
  });

  it("offers only the Feed for members from the Feed and from Me: no whole-archive or own-photographs family link", () => {
    for (const context of [{ kind: "archive" }, { kind: "mine" }] satisfies ShareContext[]) {
      const options = shareTargets(context, { role: "alumnus" });
      assert.deepEqual(ids(options), ["members-link"], context.kind);
      assert.equal(membersPath(options), "/archive");
    }
  });

  it("offers nothing for a batch that is not a valid pass-out year", () => {
    for (const year of [1800, 99999, 1978.5, Number.NaN, -1]) {
      assert.deepEqual(ids(shareTargets({ kind: "batch", year }, { role: "alumnus" })), [], String(year));
    }
  });

  it("offers nothing for a photograph id that is not a real id", () => {
    for (const bad of ["", "abc", "../admin", `${photoId}/../../me`, `${photoId}?x=1`]) {
      assert.deepEqual(ids(shareTargets({ kind: "photo", photoId: bad, updatedAt }, { role: "alumnus" })), [], bad);
    }
  });

  it("names every option and its note from the content file", () => {
    const batch = shareTargets({ kind: "batch", year: 1978 }, { role: "alumnus" });
    assert.deepEqual(
      batch.map((option) => [option.label, option.note]),
      [
        [copy.share.membersLink, copy.share.membersNote],
        [copy.share.familyLink, copy.share.familyNote(SHARE_LINK_HOURS)],
        [copy.share.whatsappBatch, copy.share.whatsappNote],
      ],
    );
    const photo = shareTargets({ kind: "photo", photoId, updatedAt }, { role: "alumnus" });
    assert.deepEqual(photo[0] && [photo[0].label, photo[0].note], [copy.share.sendPhoto, copy.share.sendPhotoNote]);
  });

  it("gives every role the same options and never offers replacing or extending a link", () => {
    const contexts: ShareContext[] = [{ kind: "photo", photoId, updatedAt }, { kind: "batch", year: 1978 }, { kind: "mine" }, { kind: "archive" }];
    for (const context of contexts) {
      const first = shareTargets(context, { role: "alumnus" });
      for (const role of roles) {
        const options = shareTargets(context, { role });
        assert.deepEqual(options, first, `${context.kind} ${role}`);
        for (const option of options) assert.doesNotMatch(option.id, /rotate|replace|extend|archive|member-photos/);
      }
    }
  });

  it("links members only to pages that check sign-in, never a family link's own address or the API", () => {
    const contexts: ShareContext[] = [{ kind: "photo", photoId, updatedAt }, { kind: "batch", year: 1978 }, { kind: "mine" }, { kind: "archive" }];
    for (const context of contexts) {
      const path = membersPath(shareTargets(context, { role: "admin" })) ?? "";
      assert.match(path, /^\/(photo\/[0-9a-f-]{36}|batch\/\d{4}|archive)$/);
    }
  });
});
