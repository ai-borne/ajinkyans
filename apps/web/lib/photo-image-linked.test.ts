import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR, devicePhotoName, photoImagePath, type PhotoImageVariant } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { NEVER_BY_THE_BROWSER, edgeStore, get, id, keys, memberId, row, serve, setup, stored, uploaderId, version } from "./photo-image-fixtures.ts";
import type { PhotoKeyRow } from "./photo-image.ts";
import type { LinkedPhoto } from "./photo-link.ts";
import { legacyDisplayKey } from "./r2.ts";
import { json } from "./responses.ts";

const link: LinkedPhoto = { version, uploaderId };
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const everyFile = () => ({ [keys.thumb]: stored("t"), [keys.display]: stored("d"), [keys.master]: stored("m") });
type Edge = ReturnType<typeof edgeStore>;

const ask = (world: ReturnType<typeof setup>, variant: PhotoImageVariant, shortcuts: { link?: LinkedPhoto | null; edge?: Edge["edge"] }, headers = {}) =>
  serve(get(photoImagePath(id, variant, version), headers), id, variant, world, world.viewer, undefined, shortcuts);

describe("a photograph asked for with an accepted link", () => {
  it("is sent without asking the database, marked for the member's device as before", async () => {
    for (const variant of ["thumb", "display"] as const) {
      const world = setup({ objects: everyFile(), lookupError: true });
      const response = await ask(world, variant, { link });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), variant[0]);
      assert.deepEqual(world.calls, { lookups: [], reads: [keys[variant]] });
      assert.deepEqual([response.headers.get(DEVICE_PHOTO_FOR), response.headers.get(DEVICE_PHOTO_BY)], [memberId, uploaderId]);
      assert.equal(response.headers.get("cache-control"), NEVER_BY_THE_BROWSER);
      assert.equal(response.headers.get("content-type"), "image/jpeg");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    }
  });

  it("goes back to the database when the usual file is missing, and shows what an older photograph has", async () => {
    const old: PhotoKeyRow = { ...row, display_key: legacyDisplayKey(id), thumb_key: null };
    const { edge, kept } = edgeStore();
    for (const variant of ["thumb", "display"] as const) {
      const world = setup({ rows: { [id]: old }, objects: { [legacyDisplayKey(id)]: stored("old") } });
      const response = await ask(world, variant, { link, edge });
      assert.equal(await response.text(), "old");
      assert.equal(response.headers.get("content-type"), "image/webp");
      assert.deepEqual(world.calls, { lookups: [id], reads: [keys[variant], legacyDisplayKey(id)] });
    }
    await settled();
    // The larger file that stood in for a thumbnail is never kept as if it were one.
    assert.deepEqual([...kept.keys()], [devicePhotoName({ variant: "display", id, version })]);
  });

  it("is still the database's to decide when there is no accepted link", async () => {
    const world = setup({ rows: {}, objects: everyFile() });
    const { edge } = edgeStore();
    assert.equal((await ask(world, "thumb", { link: null, edge })).status, 404);
    assert.deepEqual(world.calls, { lookups: [id], reads: [] });
  });

  it("never opens the original: the database is asked, and the edge is neither looked in nor given it", async () => {
    const { edge, kept, looked } = edgeStore();
    const refused = setup({ rows: {}, objects: everyFile() });
    assert.equal((await ask(refused, "master", { link, edge })).status, 404);
    const allowed = setup({ rows: { [id]: row }, objects: everyFile() });
    assert.equal(await (await ask(allowed, "master", { link, edge })).text(), "m");
    await settled();
    assert.deepEqual([allowed.calls.lookups, looked, [...kept]], [[id], [], []]);
  });

  it("is nothing to somebody who is not signed in", async () => {
    const world = setup({ rows: { [id]: row }, objects: everyFile() });
    const { edge, looked } = edgeStore();
    const refusal = json({ error: copy.errors.signInRequired }, 401);
    const response = await serve(get(photoImagePath(id, "thumb", version)), id, "thumb", world, refusal, undefined, { link, edge });
    assert.equal(response.status, 401);
    assert.deepEqual([world.calls.lookups, world.calls.reads, looked], [[], [], []]);
  });
});

describe("copies kept at the edge for every member", () => {
  it("answer the next request, by link or by the database's word, without storage", async () => {
    const { edge } = edgeStore();
    const first = setup({ objects: everyFile() });
    assert.equal(await (await ask(first, "thumb", { link, edge })).text(), "t");
    await settled();
    const linked = setup({});
    const response = await ask(linked, "thumb", { link, edge });
    assert.equal(await response.text(), "t");
    assert.deepEqual(linked.calls, { lookups: [], reads: [] });
    const checked = setup({ rows: { [id]: row } });
    assert.equal(await (await ask(checked, "thumb", { edge })).text(), "t");
    assert.deepEqual(checked.calls, { lookups: [id], reads: [] });
    for (const answer of [response]) {
      assert.equal(answer.headers.get("cache-control"), NEVER_BY_THE_BROWSER);
      assert.equal(answer.headers.get(DEVICE_PHOTO_FOR), memberId);
      assert.equal(answer.headers.get("etag"), '"tag-1"');
    }
  });

  it("are never served, or even looked for, before a link was accepted or the database said yes", async () => {
    const { edge, looked } = edgeStore();
    await (await ask(setup({ objects: everyFile() }), "thumb", { link, edge })).text();
    await settled();
    looked.length = 0;
    const refused = await ask(setup({ rows: {} }), "thumb", { link: null, edge });
    assert.equal(refused.status, 404);
    const down = await ask(setup({ lookupError: true }), "thumb", { edge });
    assert.equal(down.status, 503);
    assert.deepEqual(looked, []);
  });

  it("are named by size, photograph and version only, never by the version an unproved address made up", async () => {
    const { edge, kept, looked } = edgeStore();
    const world = setup({ rows: { [id]: row }, objects: everyFile() });
    await (await serve(get(`/x?v=999&by=${uploaderId}&until=1&sig=${"0".repeat(64)}`), id, "display", world, world.viewer, undefined, { link: null, edge })).text();
    await settled();
    const name = devicePhotoName({ variant: "display", id, version });
    assert.deepEqual([looked, [...kept.keys()]], [[name], [name]]);
  });

  it("are not used for a photograph with no version, whose files could change under the same name", async () => {
    const { edge, looked, kept } = edgeStore();
    const world = setup({ rows: { [id]: { ...row, updated_at: null } }, objects: everyFile() });
    assert.equal(await (await ask(world, "thumb", { edge })).text(), "t");
    assert.deepEqual([looked, [...kept]], [[], []]);
  });

  it("answer 304 to a browser that has the picture already, and an answer with no picture is never kept", async () => {
    const { edge, kept } = edgeStore();
    const world = setup({ objects: everyFile() });
    const response = await ask(world, "thumb", { link, edge }, { "if-none-match": '"tag-1"' });
    assert.equal(response.status, 304);
    assert.deepEqual([...kept], []);
    await (await ask(world, "display", { link, edge })).text();
    await settled();
    assert.equal((await ask(setup({}), "display", { link, edge }, { "if-none-match": '"tag-1"' })).status, 304);
  });
});
