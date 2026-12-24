import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_FOR, FAMILY_IMAGE_SECONDS, FAMILY_IMAGE_VARIANTS, sharedImagePath, photoVersion } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { findFamilyPhoto, sharedImageViewer } from "./shared-image.ts";
import type { FamilyDb } from "./family-service.ts";
import { servePhotoImage, type PhotoKeyRow } from "./photo-image.ts";
import { photoObjectKeys, type StoredPhoto } from "./r2.ts";

const shown = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const held = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const removed = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e03";
const missing = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e04";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const version = photoVersion(updatedAt)!;
// The family cookie holds a link's hash.
const hash = "ab".repeat(32);

type StoredRow = PhotoKeyRow & { moderation_status: string; deleted_at: string | null };

function rowFor(id: string, extra: Partial<StoredRow> = {}): StoredRow {
  const keys = photoObjectKeys(id);
  return {
    display_key: keys.display,
    thumb_key: keys.thumb,
    master_key: keys.master,
    updated_at: updatedAt,
    moderation_status: "clear",
    deleted_at: null,
    ...extra,
  };
}

// A stand-in for the database that applies whatever filters the code asks for, so a missing rule shows up as a wrong answer.
function fakeService(rows: Record<string, StoredRow>, options: { fail?: boolean } = {}) {
  const asked: { columns: string; filters: [string, string, unknown][] }[] = [];
  const service = {
    // share_link_shows: here the live link shows every photograph, so the clear and not-removed filters are what is tested.
    async rpc(name: string) {
      assert.equal(name, "share_link_shows");
      return { data: true, error: null };
    },
    from(table: string) {
      assert.equal(table, "photos");
      const query = { columns: "", filters: [] as [string, string, unknown][] };
      asked.push(query);
      const chain = {
        select(columns: string) {
          query.columns = columns;
          return chain;
        },
        eq(column: string, value: unknown) {
          query.filters.push(["eq", column, value]);
          return chain;
        },
        is(column: string, value: unknown) {
          query.filters.push(["is", column, value]);
          return chain;
        },
        async maybeSingle() {
          if (options.fail) return { data: null, error: { message: "database" } };
          const row = Object.entries(rows).find(([id]) =>
            query.filters.every(([kind, column, value]) => {
              const own = column === "id" ? id : (rows[id] as unknown as Record<string, unknown>)[column];
              return kind === "is" ? own === value : own === value;
            }),
          );
          if (!row) return { data: null, error: null };
          const { display_key, thumb_key, master_key, updated_at } = row[1];
          return { data: { display_key, thumb_key, master_key, updated_at }, error: null };
        },
      };
      return chain;
    },
  };
  return { service: service as unknown as FamilyDb, asked };
}

function stored(text: string): StoredPhoto {
  return { body: new Response(text).body!, etag: '"t1"', size: text.length };
}

async function serve(hash: string | null, id: string, variant: string, query = "", rows = {} as Record<string, StoredRow>) {
  const world = fakeService({ [shown]: rowFor(shown), [held]: rowFor(held, { moderation_status: "pending" }), [removed]: rowFor(removed, { deleted_at: "2026-01-01T00:00:00Z" }), ...rows });
  const reads: string[] = [];
  const response = await servePhotoImage({
    request: new Request(`https://example.test/api/v1/shared/photos/${id}/image/${variant}${query}`),
    id,
    variant,
    viewer: sharedImageViewer(hash, world.service),
    read: async (key) => {
      reads.push(key);
      return stored(key);
    },
    allowed: FAMILY_IMAGE_VARIANTS,
  });
  return { response, reads, world };
}

describe("who the family link shows a photograph to", () => {
  it("refuses with the family link's own message when there is no family cookie", async () => {
    const { response, reads, world } = await serve(null, shown, "thumb");
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: apiErrors.familyLinkDenied });
    assert.deepEqual(reads, []);
    assert.deepEqual(world.asked, []);
  });

  it("shows a photograph that is clear and not removed", async () => {
    const { response, reads } = await serve(hash, shown, "thumb");
    assert.equal(response.status, 200);
    assert.deepEqual(reads, [photoObjectKeys(shown).thumb]);
  });

  it("does not show one that is held for review, or removed, and never reads its file", async () => {
    for (const id of [held, removed, missing]) {
      const { response, reads } = await serve(hash, id, "display");
      assert.equal(response.status, 404, id);
      assert.deepEqual(reads, [], id);
    }
  });

  it("asks the database for the key columns and the version only, with the id, the clear rule and the not-removed rule", async () => {
    const { world } = await serve(hash, shown, "display");
    assert.deepEqual(world.asked, [
      {
        columns: "display_key, thumb_key, master_key, updated_at",
        filters: [
          ["eq", "id", shown],
          ["eq", "moderation_status", "clear"],
          ["is", "deleted_at", null],
        ],
      },
    ]);
  });

  it("answers 503 with no detail when the database fails", async () => {
    const world = fakeService({ [shown]: rowFor(shown) }, { fail: true });
    await assert.rejects(() => findFamilyPhoto(world.service, shown));
    const response = await servePhotoImage({
      request: new Request("https://example.test/x"),
      id: shown,
      variant: "thumb",
      viewer: sharedImageViewer(hash, world.service),
      read: async () => stored("x"),
      allowed: FAMILY_IMAGE_VARIANTS,
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: apiErrors.imageFailed });
  });
});

describe("which copies the family link serves", () => {
  it("serves the thumbnail and the display file", async () => {
    for (const variant of FAMILY_IMAGE_VARIANTS) {
      const { response, reads } = await serve(hash, shown, variant);
      assert.equal(response.status, 200, variant);
      assert.equal(reads[0], photoObjectKeys(shown)[variant]);
    }
  });

  it("refuses the original and anything else off the list, before the database is asked", async () => {
    for (const bad of ["master", "original", "THUMB", "thumb.jpg", "../master", ""]) {
      const { response, reads, world } = await serve(hash, shown, bad);
      assert.equal(response.status, 400, bad);
      assert.deepEqual(reads, []);
      assert.deepEqual(world.asked, []);
    }
  });

  it("reads the key built from the photograph's id, whatever the database row says", async () => {
    const odd = rowFor(shown, { display_key: "photos/someone-else/display.jpg", thumb_key: "photos/someone-else/thumb.jpg" });
    for (const variant of FAMILY_IMAGE_VARIANTS) {
      const { response, reads } = await serve(hash, shown, variant, "", { [shown]: odd });
      assert.equal(response.status, 404, variant);
      assert.deepEqual(reads, [], variant);
    }
  });
});

describe("what the family link's picture answers with", () => {
  it("carries only image headers: a real image type, no sniffing, no indexing, private", async () => {
    const { response } = await serve(hash, shown, "thumb");
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-robots-tag"), "noindex, noimageindex, noarchive");
    assert.match(response.headers.get("cache-control") ?? "", /^private/);
    assert.doesNotMatch(response.headers.get("cache-control") ?? "", /public|s-maxage/);
    assert.equal(response.headers.get("set-cookie"), null);
  });

  it("is kept for an hour when the address carries the current version, and never marked for a device to keep", async () => {
    const path = sharedImagePath(shown, "thumb", version);
    const { response } = await serve(hash, shown, "thumb", path.slice(path.indexOf("?")));
    assert.equal(response.headers.get("cache-control"), `private, max-age=${FAMILY_IMAGE_SECONDS}, immutable`);
    assert.equal(response.headers.get(DEVICE_PHOTO_FOR), null);
  });

  it("is checked again each time when the address has no version or the wrong one", async () => {
    for (const query of ["", "?v=1"]) {
      const { response } = await serve(hash, shown, "thumb", query);
      assert.equal(response.headers.get("cache-control"), "private, no-cache", query);
    }
  });

  it("is a new address, so a new file, after the photograph's files change", async () => {
    const changed = rowFor(shown, { updated_at: "2026-12-19T00:00:00.000001+00:00" });
    const next = photoVersion(changed.updated_at!)!;
    assert.notEqual(sharedImagePath(shown, "thumb", next), sharedImagePath(shown, "thumb", version));
    const fresh = await serve(hash, shown, "thumb", `?v=${next}`, { [shown]: changed });
    assert.match(fresh.response.headers.get("cache-control") ?? "", /immutable/);
    const old = await serve(hash, shown, "thumb", `?v=${version}`, { [shown]: changed });
    assert.equal(old.response.headers.get("cache-control"), "private, no-cache");
  });
});

describe("how the family link's image route file is wired", () => {
  const route = readFileSync(join(import.meta.dirname, "../app/api/v1/shared/photos/[id]/image/[variant]/route.ts"), "utf8");

  it("refuses a bad id or copy before any database read, and passes only the family's copies on", () => {
    assert.match(route, /validImageRequest\(id, variant, FAMILY_IMAGE_VARIANTS\)/);
    assert.ok(route.indexOf("if (!validImageRequest(") < route.indexOf("sharedImageViewer(readCookie"));
    assert.match(route, /allowed: FAMILY_IMAGE_VARIANTS/);
  });

  it("reads storage on the server and hands out no storage address, member session or cookie", () => {
    assert.match(route, /getPhotoObject\(workerEnv\(\), key\)/);
    assert.doesNotMatch(route, /redirect|signedGetUrl|X-Amz|authedClient|createSupabaseServer|cookies\.set|set-cookie/i);
  });

  it("takes the id and copy from the address only, and exports only GET", () => {
    assert.match(route, /const \{ id, variant \} = await context\.params/);
    assert.match(route, /export async function GET/);
    assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
    assert.doesNotMatch(route, /formData|request\.json/);
  });
});
