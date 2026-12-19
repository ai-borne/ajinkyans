import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { shareTargets, type ShareContext, type ShareOption } from "./share-targets.ts";

const photoId = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const roles = [...profileRoles, "", "founder"];
const ids = (options: ShareOption[]) => options.map((option) => option.id);
const membersPath = (options: ShareOption[]) => options.find((option) => option.id === "members-link")?.path;

describe("share targets", () => {
  it("offers a photograph's own members page and the family link", () => {
    const options = shareTargets({ kind: "photo", photoId }, { role: "alumnus" });
    assert.deepEqual(ids(options), ["members-link", "family-link"]);
    assert.equal(membersPath(options), `/photo/${photoId}`);
  });

  it("offers a batch's members page, the family link and telling the batch on WhatsApp", () => {
    const options = shareTargets({ kind: "batch", year: 1978 }, { role: "alumnus" });
    assert.deepEqual(ids(options), ["members-link", "family-link", "whatsapp-batch"]);
    assert.equal(membersPath(options), "/batch/1978");
    const whatsapp = options.find((option) => option.id === "whatsapp-batch");
    assert.equal(whatsapp?.id === "whatsapp-batch" ? whatsapp.year : null, 1978);
  });

  it("offers the Feed for members and the family link from the Feed and from Me", () => {
    for (const context of [{ kind: "archive" }, { kind: "mine" }] satisfies ShareContext[]) {
      const options = shareTargets(context, { role: "alumnus" });
      assert.deepEqual(ids(options), ["members-link", "family-link"], context.kind);
      assert.equal(membersPath(options), "/archive");
    }
  });

  it("tells the batch on WhatsApp only for a valid pass-out year, and links no page for any other", () => {
    for (const year of [1800, 99999, 1978.5, Number.NaN, -1]) {
      const options = shareTargets({ kind: "batch", year }, { role: "alumnus" });
      assert.deepEqual(ids(options), ["family-link"], String(year));
    }
  });

  it("links no page for a photograph id that is not a real id", () => {
    for (const bad of ["", "abc", "../admin", `${photoId}/../../me`, `${photoId}?x=1`]) {
      assert.deepEqual(ids(shareTargets({ kind: "photo", photoId: bad }, { role: "alumnus" })), ["family-link"], bad);
    }
  });

  it("names every option and its note from the content file", () => {
    const options = shareTargets({ kind: "batch", year: 1978 }, { role: "alumnus" });
    assert.deepEqual(
      options.map((option) => [option.label, option.note]),
      [
        [copy.share.membersLink, copy.share.membersNote],
        [copy.share.familyLink, copy.share.familyNote],
        [copy.share.whatsappBatch, copy.share.whatsappNote],
      ],
    );
  });

  it("gives every role the same options and never offers replacing the family link", () => {
    const contexts: ShareContext[] = [{ kind: "photo", photoId }, { kind: "batch", year: 1978 }, { kind: "mine" }, { kind: "archive" }];
    for (const context of contexts) {
      const first = shareTargets(context, { role: "alumnus" });
      for (const role of roles) {
        const options = shareTargets(context, { role });
        assert.deepEqual(options, first, `${context.kind} ${role}`);
        for (const option of options) {
          assert.notEqual(option.label, copy.glance.rotate);
          assert.doesNotMatch(option.id, /rotate|replace/);
        }
      }
    }
  });

  it("links members only to pages that check sign-in, never the family link's own address or the API", () => {
    const contexts: ShareContext[] = [{ kind: "photo", photoId }, { kind: "batch", year: 1978 }, { kind: "mine" }, { kind: "archive" }];
    for (const context of contexts) {
      const path = membersPath(shareTargets(context, { role: "admin" })) ?? "";
      assert.match(path, /^\/(photo\/[0-9a-f-]{36}|batch\/\d{4}|archive)$/);
    }
  });
});
