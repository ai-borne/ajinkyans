import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX, PHOTO_PAGE_SIZE, SHARE_KINDS } from "./constants";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";
import { fetchShareHeader, fetchSharedPhotos, shareLinkRow, sharedPhotosArgs } from "./share-links";
import { SHARE_HASH_PATTERN } from "./share-token";

const hash = "ab".repeat(32);
const linkId = "00000000-0000-4000-8000-0000000010a1";
const member = "00000000-0000-4000-8000-0000000010b1";
const photo = "00000000-0000-4000-8000-0000000010c1";

// The share kinds and page sizes live once, in constants.ts. The migration has to repeat them, so these tests keep the
// two in step. The migration is found by what it creates, so this unit test needs no database.
const migrations = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
const creators = readdirSync(migrations)
  .map((name) => readFileSync(join(migrations, name), "utf8").replace(/--.*$/gm, ""))
  .filter((text) => text.includes("create type public.share_kind"));
const sql = creators[0] ?? "";

describe("the share links migration agrees with constants.ts", () => {
  it("is exactly one migration: the one that creates the share kinds", () => {
    expect(creators).toHaveLength(1);
  });

  it("offers exactly the kinds in SHARE_KINDS, in order", () => {
    const list = /create type public\.share_kind as enum \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    expect(list.split(",").map((item) => item.trim().replace(/'/g, ""))).toEqual([...SHARE_KINDS]);
  });

  it("pages shared photographs as the Feed does: PHOTO_PAGE_SIZE by default, never more than PHOTO_PAGE_MAX", () => {
    expect(sql).toContain(`p_limit integer default ${PHOTO_PAGE_SIZE}`);
    expect(sql).toContain(`p_limit > ${PHOTO_PAGE_MAX}`);
  });

  it("stores a hash of exactly the shape SHARE_HASH_PATTERN accepts", () => {
    expect(sql).toContain(`token_hash ~ '${SHARE_HASH_PATTERN.source}'`);
  });
});

describe("shareLinkRow", () => {
  const base = { id: linkId, createdBy: member, tokenHash: hash };

  it("writes the photo for a photo link, and nothing else as its target", () => {
    expect(shareLinkRow({ ...base, target: { kind: "photo", photoId: photo } })).toEqual({
      id: linkId, token_hash: hash, created_by: member, kind: "photo", photo_id: photo, batch_year: null,
    });
  });

  it("writes the year for a batch link", () => {
    expect(shareLinkRow({ ...base, target: { kind: "batch", batchYear: 1998 } })).toEqual({
      id: linkId, token_hash: hash, created_by: member, kind: "batch", photo_id: null, batch_year: 1998,
    });
  });

  it("writes no target for the member's own photographs or the whole archive", () => {
    for (const kind of ["member", "archive"] as const) {
      expect(shareLinkRow({ ...base, target: { kind } })).toEqual({
        id: linkId, token_hash: hash, created_by: member, kind, photo_id: null, batch_year: null,
      });
    }
  });
});

describe("fetchShareHeader", () => {
  const row = { sharer_username: "Ravi", sharer_passout_year: 1998, kind: "batch", batch_year: 1998 };

  it("asks with the hash only and names the four facts for the screen", async () => {
    const database = fake({ data: [row] });
    expect(await fetchShareHeader(database.client, hash)).toEqual({
      ok: true,
      header: { sharerName: "Ravi", sharerPassoutYear: 1998, kind: "batch", batchYear: 1998 },
    });
    expect(database.asked).toEqual([["rpc", "share_link_header", { p_token_hash: hash }]]);
  });

  it("has no link when the database finds none (revoked, unknown, or the sharer left)", async () => {
    expect(await fetchShareHeader(fake({ data: [] }).client, hash)).toEqual({ ok: false, reason: "not_found" });
  });

  it("does not ask at all for something that is not a hash", async () => {
    for (const odd of ["", "AB".repeat(32), "ab".repeat(31), `${"ab".repeat(32)}'`]) {
      const database = fake({ data: [row] });
      expect(await fetchShareHeader(database.client, odd)).toEqual({ ok: false, reason: "not_found" });
      expect(database.asked).toEqual([]);
    }
  });

  it("has failed when the database refuses, throws, or answers with anything but the four facts", async () => {
    const odd = [
      { data: null },
      { data: "odd" },
      { data: [{ ...row, kind: "everything" }] },
      { data: [{ ...row, sharer_username: 7 }] },
      { data: [{ ...row, sharer_passout_year: "1998" }] },
      { data: [{ ...row, batch_year: 19.5 }] },
      { data: [{ ...row, sharer_school_number: "1234" }] },
    ];
    for (const answer of [...plainFailures, ...odd]) {
      expect(await fetchShareHeader(fake(answer).client, hash)).toEqual({ ok: false, reason: "failed" });
    }
  });
});

describe("fetchSharedPhotos", () => {
  const card = {
    id: photo, uploader_username: "Ravi", capture_year: 1998, capture_on: null, decade: 1990, batch_year: 1998,
    house: null, occasion: null, occasion_note: null, created_at: "2026-12-20T10:00:00Z", tagged_usernames: [],
  };

  it("asks for one page, newest posted first, with the hash and the cursor", () => {
    expect(sharedPhotosArgs(hash, null)).toEqual({
      p_token_hash: hash, p_cursor_created_at: null, p_cursor_id: null, p_limit: PHOTO_PAGE_SIZE,
    });
    expect(sharedPhotosArgs(hash, { createdAt: card.created_at, id: photo })).toEqual({
      p_token_hash: hash, p_cursor_created_at: card.created_at, p_cursor_id: photo, p_limit: PHOTO_PAGE_SIZE,
    });
  });

  it("returns the page the database gives", async () => {
    const database = fake({ data: [card] });
    expect(await fetchSharedPhotos(database.client, hash, null)).toEqual({ ok: true, photos: [card] });
    expect(database.asked).toEqual([["rpc", "shared_photos", sharedPhotosArgs(hash, null)]]);
  });

  it("lists nothing, without asking, for something that is not a hash", async () => {
    const database = fake({ data: [card] });
    expect(await fetchSharedPhotos(database.client, "nope", null)).toEqual({ ok: true, photos: [] });
    expect(database.asked).toEqual([]);
  });

  it("has failed when the database refuses, throws, or answers with something odd", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: "odd" }]) {
      expect(await fetchSharedPhotos(fake(answer).client, hash, null)).toEqual({ ok: false, reason: "failed" });
    }
  });
});
