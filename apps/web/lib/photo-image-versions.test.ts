import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR, FAMILY_IMAGE_VARIANTS, PHOTO_IMAGE_VARIANTS, photoImagePath, photoVersion, type PhotoImageVariant } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { NEVER_BY_THE_BROWSER, get, id, keys, memberId, row, serve, setup, stored, uploaderId, version } from "./photo-image-fixtures.ts";
import { validImageRequest } from "./photo-image.ts";

describe("versioned addresses, and which pictures a member's device may keep", () => {
  const ask = (query: string, source = row, variant: PhotoImageVariant = "display") => {
    const world = setup({ rows: { [id]: source }, objects: { [keys[variant]]: stored("d") } });
    return serve(get(`${photoImagePath(id, variant)}${query}`), id, variant, world);
  };
  const marks = (response: Response) => [response.headers.get(DEVICE_PHOTO_FOR), response.headers.get(DEVICE_PHOTO_BY)];

  it("marks a current thumbnail or screen-size copy as this member's to keep, with who added it so a block can forget it", async () => {
    for (const variant of ["thumb", "display"] as const) assert.deepEqual(marks(await ask(`?v=${version}`, row, variant)), [memberId, uploaderId]);
  });

  it("never marks the original", async () => {
    assert.deepEqual(marks(await ask(`?v=${version}`, row, "master")), [null, null]);
  });

  it("tells the browser's own cache to keep no member's photograph, whatever the address or the size", async () => {
    for (const variant of PHOTO_IMAGE_VARIANTS) {
      for (const query of ["", "?v=1", `?v=${version}`]) assert.equal((await ask(query, row, variant)).headers.get("cache-control"), NEVER_BY_THE_BROWSER, `${variant}${query}`);
    }
  });

  it("marks nothing when the address has no version, or one that is not the photograph's current one", async () => {
    for (const query of ["", "?v=1", `?v=${version}0`, `?v=${Number(version) - 1}`, "?v=", "?v=abc", "?v=%00", `?v=${version}&v=1`, "?v[]=1"]) {
      assert.deepEqual(marks(await ask(query)), [null, null], query);
    }
  });

  it("marks nothing when the database has no version for the photograph", async () => {
    assert.deepEqual(marks(await ask(`?v=${version}`, { ...row, updated_at: null })), [null, null]);
  });

  it("gives a photograph whose files changed a new address, and answers the old address with the new file, unmarked", async () => {
    const changed = "2026-12-19T09:15:00.000001+00:00";
    const newVersion = photoVersion(changed)!;
    assert.notEqual(newVersion, version);
    assert.notEqual(photoImagePath(id, "display", newVersion), photoImagePath(id, "display", version));
    assert.equal(marks(await ask(`?v=${newVersion}`, { ...row, updated_at: changed }))[0], memberId);
    const stale = await ask(`?v=${version}`, { ...row, updated_at: changed });
    assert.equal(stale.status, 200);
    assert.deepEqual(marks(stale), [null, null]);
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
    assert.equal(validImageRequest(id, "master", FAMILY_IMAGE_VARIANTS), false);
    assert.equal(validImageRequest(id, "thumb", FAMILY_IMAGE_VARIANTS), true);
  });
});

describe("a list of copies narrower than the full list", () => {
  it("answers 400, before any lookup, for a copy that is on the full list but not on the narrower one", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.master]: stored("m") } });
    const response = await serve(get(photoImagePath(id, "master")), id, "master", world, world.viewer, FAMILY_IMAGE_VARIANTS);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: apiErrors.badPhotoRequest });
    assert.deepEqual(world.calls, { lookups: [], reads: [] });
  });

  it("serves the copies that are on it", async () => {
    for (const variant of FAMILY_IMAGE_VARIANTS) {
      const world = setup({ rows: { [id]: row }, objects: { [keys[variant]]: stored(variant) } });
      const response = await serve(get(photoImagePath(id, variant)), id, variant, world, world.viewer, FAMILY_IMAGE_VARIANTS);
      assert.equal(response.status, 200, variant);
    }
  });
});
