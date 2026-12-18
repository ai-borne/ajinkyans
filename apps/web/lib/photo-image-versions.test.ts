import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GLANCE_IMAGE_VARIANTS, PHOTO_IMAGE_VARIANTS, photoImagePath, photoVersion } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { IMMUTABLE, get, id, keys, row, serve, setup, stored, version } from "./photo-image-fixtures.ts";
import { validImageRequest } from "./photo-image.ts";

describe("versioned addresses and how long a browser keeps their files", () => {
  const ask = (query: string, source = row) => {
    const world = setup({ rows: { [id]: source }, objects: { [keys.display]: stored("d") } });
    return serve(get(`${photoImagePath(id, "display")}${query}`), id, "display", world);
  };

  it("lets a browser keep the file for a year when the address carries the photograph's current version", async () => {
    const response = await ask(`?v=${version}`);
    assert.equal(response.headers.get("cache-control"), IMMUTABLE);
  });

  it("makes the browser ask again, with its tag, when the address has no version", async () => {
    const response = await ask("");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-cache");
    assert.ok(response.headers.get("etag"));
  });

  it("makes the browser ask again when the version is not the photograph's current one, so a stale address heals", async () => {
    for (const query of ["?v=1", `?v=${version}0`, `?v=${Number(version) - 1}`, "?v=", "?v=abc", "?v=%00", `?v=${version}&v=1`, "?v[]=1"]) {
      assert.equal((await ask(query)).headers.get("cache-control"), "private, no-cache", query);
    }
  });

  it("never keeps a file for a year when the database has no version for the photograph", async () => {
    const response = await ask(`?v=${version}`, { ...row, updated_at: null });
    assert.equal(response.headers.get("cache-control"), "private, no-cache");
  });

  it("gives a photograph whose files changed a new address, and answers the old address with the new file", async () => {
    const changed = "2026-12-19T09:15:00.000001+00:00";
    const newVersion = photoVersion(changed)!;
    assert.notEqual(newVersion, version);
    assert.notEqual(photoImagePath(id, "display", newVersion), photoImagePath(id, "display", version));
    const current = await ask(`?v=${newVersion}`, { ...row, updated_at: changed });
    assert.equal(current.headers.get("cache-control"), IMMUTABLE);
    const stale = await ask(`?v=${version}`, { ...row, updated_at: changed });
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get("cache-control"), "private, no-cache");
  });

  it("does not let the version choose a file or skip a check: the same checks run and the same file is read", async () => {
    const world = setup({ rows: {}, objects: { [keys.display]: stored("d") } });
    const refused = await serve(get(`/x?v=${version}`), id, "display", world);
    assert.equal(refused.status, 404);
    assert.deepEqual(world.calls.reads, []);
    const bad = await serve(get(`/x?v=${version}`), id, "original", world);
    assert.equal(bad.status, 400);
    const other = setup({ rows: { [id]: row }, objects: { [keys.display]: stored("d") } });
    await serve(get(`/x?v=../../${version}`), id, "display", other);
    assert.deepEqual(other.calls.reads, [keys.display]);
  });
});

describe("checking an address before anything is looked up", () => {
  it("accepts a photograph id with a copy on the list", () => {
    assert.equal(validImageRequest(id, "thumb", PHOTO_IMAGE_VARIANTS), true);
    assert.equal(validImageRequest(id.toUpperCase(), "master", PHOTO_IMAGE_VARIANTS), true);
  });

  it("refuses an id that is not a UUID or a copy that is not on the given list", () => {
    assert.equal(validImageRequest("abc", "thumb", PHOTO_IMAGE_VARIANTS), false);
    assert.equal(validImageRequest(id, "original", PHOTO_IMAGE_VARIANTS), false);
    assert.equal(validImageRequest(id, "master", GLANCE_IMAGE_VARIANTS), false);
    assert.equal(validImageRequest(id, "thumb", GLANCE_IMAGE_VARIANTS), true);
  });
});

describe("a list of copies narrower than the full list", () => {
  it("answers 400, before any lookup, for a copy that is on the full list but not on the narrower one", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.master]: stored("m") } });
    const response = await serve(get(photoImagePath(id, "master")), id, "master", world, world.viewer, GLANCE_IMAGE_VARIANTS);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: apiErrors.badPhotoRequest });
    assert.deepEqual(world.calls, { lookups: [], reads: [] });
  });

  it("serves the copies that are on it", async () => {
    for (const variant of GLANCE_IMAGE_VARIANTS) {
      const world = setup({ rows: { [id]: row }, objects: { [keys[variant]]: stored(variant) } });
      const response = await serve(get(photoImagePath(id, variant)), id, variant, world, world.viewer, GLANCE_IMAGE_VARIANTS);
      assert.equal(response.status, 200, variant);
    }
  });
});
