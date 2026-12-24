import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EDGE_PHOTO_SECONDS, edgePhotos, type EdgeCache } from "./edge-photos.ts";
import { SITE_ORIGIN } from "./site-origin.ts";
import { id, stored, version } from "./photo-image-fixtures.ts";

const photo = { variant: "thumb", id, version } as const;
const copy = () => ({ ...stored("picture"), type: "image/jpeg" });

function world(over: Partial<EdgeCache> = {}) {
  const kept = new Map<string, Response>();
  const later: Promise<unknown>[] = [];
  const opened: string[] = [];
  const cache: EdgeCache = {
    match: async (key) => kept.get(key)?.clone(),
    put: async (key, response) => void kept.set(key, new Response(await response.arrayBuffer(), response)),
    ...over,
  };
  const store = edgePhotos({ open: async (name) => (opened.push(name), cache) }, (work) => void later.push(work));
  return { store, kept, opened, done: () => Promise.all(later) };
}

describe("the copies kept at Cloudflare's edge", () => {
  it("go in while the member is being sent the same picture, and come out whole", async () => {
    const { store, done } = world();
    assert.equal(await store.find(photo), null);
    assert.equal(await new Response(store.keep(photo, copy()).body).text(), "picture");
    await done();
    const found = (await store.find(photo))!;
    assert.deepEqual([await new Response(found.body).text(), found.etag, found.size, found.type], ["picture", '"tag-1"', 7, "image/jpeg"]);
  });

  it("are named by size, photograph and version alone, in a cache of their own that no address on the site reads", async () => {
    const { store, kept, opened, done } = world();
    store.keep(photo, copy());
    await done();
    assert.deepEqual([...kept.keys()], [`${SITE_ORIGIN}/device-photos/thumb/${id}/${version}`]);
    assert.equal(new Set(opened).size, 1);
    assert.notEqual(opened[0], "default");
  });

  it("hold the picture and nothing about any member, and go by themselves after a day", async () => {
    const { store, kept, done } = world();
    store.keep(photo, copy());
    await done();
    assert.equal(EDGE_PHOTO_SECONDS, 24 * 60 * 60);
    const [response] = [...kept.values()];
    assert.deepEqual(Object.fromEntries(response!.headers), {
      "cache-control": `public, max-age=${EDGE_PHOTO_SECONDS}`,
      "content-length": "7",
      "content-type": "image/jpeg",
      etag: '"tag-1"',
    });
  });

  it("never stand in the way of a picture when the cache is broken or there is none", async () => {
    const fails = () => Promise.reject(new Error("cache"));
    const { store, done } = world({ match: fails, put: fails });
    assert.equal(await store.find(photo), null);
    assert.equal(await new Response(store.keep(photo, copy()).body).text(), "picture");
    await done();
    const none = edgePhotos({ open: fails }, () => undefined);
    assert.equal(await none.find(photo), null);
    assert.equal(await new Response(none.keep(photo, copy()).body).text(), "picture");
  });

  it("are not believed if they are not a whole picture of a kind the server serves", async () => {
    for (const odd of [new Response("<html>", { headers: { "content-type": "text/html", etag: '"x"' } }), new Response("cut", { status: 206, headers: { "content-type": "image/jpeg", etag: '"x"' } })]) {
      assert.equal(await world({ match: async () => odd }).store.find(photo), null);
    }
  });
});
