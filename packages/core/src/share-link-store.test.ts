import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SHAREABLE_KINDS, SHARE_LINK_HOURS, SHARE_LINK_LIVE_LIMIT, YEAR_MAX_ABSOLUTE, YEAR_MIN } from "./constants";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";
import { shareRequestSchema } from "./schemas";
import { fetchOwnShareLinks, makeShareLink, revokeShareLink, sharedPhotoShown } from "./share-link-store";
import { issueShareToken } from "./share-token";

const secret = "test-secret-for-share-links";
const linkId = "00000000-0000-4000-8000-0000000010a1";
const member = "00000000-0000-4000-8000-0000000010b1";
const photo = "00000000-0000-4000-8000-0000000010c1";
const hash = "ab".repeat(32);
const now = new Date("2026-12-20T10:00:00.000Z");

// The 72 hours, the one kind that can be made and the live-link cap live once, in constants.ts. The migration has to
// repeat them, so these tests keep the two in step.
const migration = readFileSync(
  fileURLToPath(new URL("../../../supabase/migrations/20261220140000_share_link_expiry.sql", import.meta.url)),
  "utf8",
).replace(/--.*$/gm, "");

describe("the expiry migration agrees with constants.ts", () => {
  it(`ends every link ${SHARE_LINK_HOURS} hours after it is made, and allows only the kinds in SHAREABLE_KINDS`, () => {
    expect(SHAREABLE_KINDS).toEqual(["batch"]);
    expect(migration).toContain(`interval '${SHARE_LINK_HOURS} hours'`);
    expect(migration).toContain(`new.kind is distinct from '${SHAREABLE_KINDS[0]}'`);
    expect(migration).toContain(`>= ${SHARE_LINK_LIVE_LIMIT}`);
  });
});

describe("shareRequestSchema: what a member may ask for", () => {
  it("accepts a batch and its pass-out year, nothing else", () => {
    expect(shareRequestSchema.parse({ kind: "batch", batchYear: 1998 })).toEqual({ kind: "batch", batchYear: 1998 });
    for (const odd of [
      { kind: "archive" },
      { kind: "member" },
      { kind: "photo", photoId: photo },
      { kind: "batch" },
      { kind: "batch", batchYear: "1998" },
      { kind: "batch", batchYear: 1998.5 },
      { kind: "batch", batchYear: YEAR_MIN - 1 },
      { kind: "batch", batchYear: YEAR_MAX_ABSOLUTE + 1 },
      { kind: "batch", batchYear: 1998, createdBy: member },
      { kind: "batch", batchYear: 1998, expiresAt: "2100-01-01" },
      null,
    ]) {
      expect(shareRequestSchema.safeParse(odd).success, JSON.stringify(odd)).toBe(false);
    }
  });
});

describe("makeShareLink", () => {
  it("writes the batch link with its own id and only the token's hash, and hands back the token and its end", async () => {
    const database = fake({ data: { expires_at: "2026-12-23T10:00:00+00:00" } });
    const made = await makeShareLink(database.client, { secret, createdBy: member, batchYear: 1998, linkId });
    const issued = await issueShareToken({ secret, linkId });
    expect(made).toEqual({ ok: true, token: issued.token, expiresAt: "2026-12-23T10:00:00+00:00" });
    expect(database.asked).toEqual([
      ["from", "share_links"],
      ["insert", { id: linkId, token_hash: issued.hash, created_by: member, kind: "batch", photo_id: null, batch_year: 1998 }],
      ["select", "expires_at"],
      ["single"],
    ]);
    expect(JSON.stringify(database.asked)).not.toContain(issued.token);
  });

  it("says when the member already has too many live links", async () => {
    const database = fake({ error: { code: "53400", message: "too many" } });
    expect(await makeShareLink(database.client, { secret, createdBy: member, batchYear: 1998, linkId })).toEqual({ ok: false, reason: "limit" });
  });

  it("has failed when the database refuses, throws or answers oddly, or the id is not a link id", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: { expires_at: 7 } }]) {
      expect(await makeShareLink(fake(answer).client, { secret, createdBy: member, batchYear: 1998, linkId })).toEqual({ ok: false, reason: "failed" });
    }
    const database = fake({ data: { expires_at: "2026-12-23T10:00:00+00:00" } });
    expect(await makeShareLink(database.client, { secret, createdBy: member, batchYear: 1998, linkId: "nope" })).toEqual({ ok: false, reason: "failed" });
    expect(database.asked).toEqual([]);
  });
});

describe("fetchOwnShareLinks", () => {
  const row = { id: linkId, kind: "batch", batch_year: 1998, created_at: "2026-12-20T09:00:00+00:00", expires_at: "2026-12-23T09:00:00+00:00" };

  it("lists only the member's own links that are not revoked and not over, newest first, and never a hash", async () => {
    const database = fake({ data: [row] });
    expect(await fetchOwnShareLinks(database.client, member, now)).toEqual({
      ok: true,
      links: [{ id: linkId, kind: "batch", batchYear: 1998, createdAt: row.created_at, expiresAt: row.expires_at }],
    });
    expect(database.asked).toEqual([
      ["from", "share_links"],
      ["select", "id, kind, batch_year, created_at, expires_at"],
      ["eq", "created_by", member],
      ["is", "revoked_at", null],
      ["gt", "expires_at", now.toISOString()],
      ["order", "created_at", { ascending: false }],
    ]);
  });

  it("has failed when the database refuses, throws or answers with something odd", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: [{ ...row, kind: "everything" }] }, { data: [{ ...row, expires_at: null }] }]) {
      expect(await fetchOwnShareLinks(fake(answer).client, member, now)).toEqual({ ok: false });
    }
  });
});

describe("revokeShareLink", () => {
  it("revokes a member's own live link only", async () => {
    const database = fake({ data: [{ id: linkId }] });
    expect(await revokeShareLink(database.client, { linkId, memberId: member, admin: false, now })).toBe("revoked");
    expect(database.asked).toEqual([
      ["from", "share_links"],
      ["update", { revoked_at: now.toISOString() }],
      ["eq", "id", linkId],
      ["is", "revoked_at", null],
      ["eq", "created_by", member],
      ["select", "id"],
    ]);
  });

  it("lets an admin revoke anyone's link", async () => {
    const database = fake({ data: [{ id: linkId }] });
    expect(await revokeShareLink(database.client, { linkId, memberId: member, admin: true, now })).toBe("revoked");
    expect(database.asked).not.toContainEqual(["eq", "created_by", member]);
  });

  it("finds nothing for someone else's link, one already revoked, or an id that is not an id", async () => {
    expect(await revokeShareLink(fake({ data: [] }).client, { linkId, memberId: member, admin: false, now })).toBe("not_found");
    const database = fake({ data: [{ id: linkId }] });
    expect(await revokeShareLink(database.client, { linkId: "../x", memberId: member, admin: true, now })).toBe("not_found");
    expect(database.asked).toEqual([]);
  });

  it("has failed when the database refuses or throws", async () => {
    for (const answer of plainFailures) {
      expect(await revokeShareLink(fake(answer).client, { linkId, memberId: member, admin: false, now })).toBe("failed");
    }
  });
});

describe("sharedPhotoShown", () => {
  it("asks the database's one rule with the hash and the photograph, and believes only a plain yes", async () => {
    const database = fake({ data: true });
    expect(await sharedPhotoShown(database.client, hash, photo)).toBe(true);
    expect(database.asked).toEqual([["rpc", "share_link_shows", { p_token_hash: hash, p_photo_id: photo }]]);
    for (const answer of [...plainFailures, { data: false }, { data: "true" }, { data: null }]) {
      expect(await sharedPhotoShown(fake(answer).client, hash, photo)).toBe(false);
    }
  });

  it("does not ask at all for something that is not a hash or a photograph id", async () => {
    for (const [badHash, badPhoto] of [["nope", photo], [hash, "nope"], ["", ""]]) {
      const database = fake({ data: true });
      expect(await sharedPhotoShown(database.client, badHash as string, badPhoto as string)).toBe(false);
      expect(database.asked).toEqual([]);
    }
  });
});
