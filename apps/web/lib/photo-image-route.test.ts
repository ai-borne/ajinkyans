import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { PHOTO_IMAGE_CACHE_SECONDS, PHOTO_IMAGE_VARIANTS, photoImagePath } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { servePhotoImage, type ImageViewer, type PhotoKeyRow } from "./photo-image.ts";
import { json } from "./responses.ts";
import { legacyDisplayKey, photoObjectKeys, type StoredPhoto } from "./r2.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const keys = photoObjectKeys(id);
const row: PhotoKeyRow = { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master };

function stored(text: string, etag = '"tag-1"'): StoredPhoto {
  return { body: new Response(text).body!, etag, size: text.length };
}

type Calls = { lookups: string[]; reads: string[] };

function setup(options: {
  rows?: Record<string, PhotoKeyRow | null>;
  objects?: Record<string, StoredPhoto | null>;
  readError?: boolean;
  lookupError?: boolean;
}) {
  const calls: Calls = { lookups: [], reads: [] };
  const viewer: ImageViewer = {
    findPhoto: async (photoId) => {
      calls.lookups.push(photoId);
      if (options.lookupError) throw new Error("database");
      return options.rows?.[photoId] ?? null;
    },
  };
  const read = async (key: string) => {
    calls.reads.push(key);
    if (options.readError) throw new Error("storage");
    return options.objects?.[key] ?? null;
  };
  return { calls, viewer, read };
}

function get(path: string, headers: Record<string, string> = {}) {
  return new Request(`https://example.test${path}`, { headers });
}

async function serve(
  request: Request,
  photoId: string,
  variant: string,
  world: ReturnType<typeof setup>,
  viewer: ImageViewer | Response = world.viewer,
) {
  return servePhotoImage({ request, id: photoId, variant, viewer, read: world.read });
}

describe("the photograph image address: who may ask", () => {
  it("answers 401 to someone who is not signed in, and touches neither the database nor storage", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.thumb]: stored("t") } });
    const refusal = json({ error: copy.errors.signInRequired }, 401);
    const response = await serve(get(photoImagePath(id, "thumb")), id, "thumb", world, refusal);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: copy.errors.signInRequired });
    assert.deepEqual(world.calls, { lookups: [], reads: [] });
  });

  it("answers 404 when the database will not show this member the photograph, and never reads storage", async () => {
    const world = setup({ rows: {}, objects: { [keys.thumb]: stored("t") } });
    const response = await serve(get(photoImagePath(id, "thumb")), id, "thumb", world);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: apiErrors.notFound });
    assert.deepEqual(world.calls, { lookups: [id], reads: [] });
  });

  it("answers 404 when the photograph's stored keys are not the ones built from its id", async () => {
    const world = setup({
      rows: { [id]: { ...row, master_key: "photos/other/master.webp" } },
      objects: { "photos/other/master.webp": stored("m") },
    });
    const response = await serve(get(photoImagePath(id, "master")), id, "master", world);
    assert.equal(response.status, 404);
    assert.deepEqual(world.calls.reads, []);
  });

  it("answers 404 when the file is missing from storage", async () => {
    const world = setup({ rows: { [id]: row }, objects: {} });
    const response = await serve(get(photoImagePath(id, "display")), id, "display", world);
    assert.equal(response.status, 404);
    assert.deepEqual(world.calls.reads, [keys.display]);
  });

  it("answers 503 with no detail when the database or storage fails, and does not let a browser keep it", async () => {
    for (const failure of [{ lookupError: true }, { readError: true }]) {
      const world = setup({ rows: { [id]: row }, ...failure });
      const response = await serve(get(photoImagePath(id, "thumb")), id, "thumb", world);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: apiErrors.imageFailed });
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
  });
});

describe("the photograph image address: what may be asked", () => {
  it("answers 400 for a copy that is not on the fixed list, before any lookup", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.thumb]: stored("t") } });
    for (const bad of ["", "original", "THUMB", "thumb.jpg", "../master", "%2e%2e", "constructor", "thumb/extra"]) {
      const response = await serve(get(`/api/v1/photos/${id}/image/${bad}`), id, bad, world);
      assert.equal(response.status, 400, bad);
      assert.deepEqual(await response.json(), { error: apiErrors.badPhotoRequest });
    }
    assert.deepEqual(world.calls, { lookups: [], reads: [] });
  });

  it("answers 400 for an id that is not a photograph id, before any lookup", async () => {
    const world = setup({ rows: { [id]: row } });
    for (const bad of ["", "abc", "../../etc/passwd", `${id}x`, id.slice(1), "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e0g"]) {
      const response = await serve(get(`/api/v1/photos/${bad}/image/thumb`), bad, "thumb", world);
      assert.equal(response.status, 400, bad);
    }
    assert.deepEqual(world.calls, { lookups: [], reads: [] });
  });

  it("accepts every copy on the list", async () => {
    for (const variant of PHOTO_IMAGE_VARIANTS) {
      const world = setup({ rows: { [id]: row }, objects: { [keys[variant]]: stored(variant) } });
      const response = await serve(get(photoImagePath(id, variant)), id, variant, world);
      assert.equal(response.status, 200, variant);
      assert.equal(await response.text(), variant);
    }
  });
});

describe("a good request for a photograph image", () => {
  it("sends the picture with a private cache, a tag, its real type, and no sniffing", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.thumb]: stored("thumb-bytes") } });
    const response = await serve(get(photoImagePath(id, "thumb")), id, "thumb", world);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "thumb-bytes");
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("cache-control"), `private, max-age=${PHOTO_IMAGE_CACHE_SECONDS}`);
    assert.equal(response.headers.get("etag"), '"tag-1"');
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-robots-tag"), "noindex, noimageindex, noarchive");
    assert.equal(response.headers.get("content-length"), String("thumb-bytes".length));
    assert.doesNotMatch(response.headers.get("cache-control") ?? "", /public|s-maxage|immutable/);
  });

  it("labels the master and a lossless display file as WebP, and a JPEG display file as JPEG", async () => {
    const master = setup({ rows: { [id]: row }, objects: { [keys.master]: stored("m") } });
    assert.equal((await serve(get("/x"), id, "master", master)).headers.get("content-type"), "image/webp");
    const old: PhotoKeyRow = { display_key: legacyDisplayKey(id), thumb_key: null, master_key: keys.master };
    const legacy = setup({ rows: { [id]: old }, objects: { [legacyDisplayKey(id)]: stored("d") } });
    assert.equal((await serve(get("/x"), id, "display", legacy)).headers.get("content-type"), "image/webp");
    const fresh = setup({ rows: { [id]: row }, objects: { [keys.display]: stored("d") } });
    assert.equal((await serve(get("/x"), id, "display", fresh)).headers.get("content-type"), "image/jpeg");
  });

  it("takes the type from the key, not from anything the stored file says about itself", async () => {
    const world = setup({
      rows: { [id]: row },
      objects: { [keys.display]: { ...stored("d"), contentType: "text/html" } as StoredPhoto },
    });
    const response = await serve(get("/x"), id, "display", world);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
  });

  it("answers 304 with no body when the browser already holds this version, and still checks who may see it", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.display]: stored("d", '"v7"') } });
    const response = await serve(get("/x", { "if-none-match": '"v7"' }), id, "display", world);
    assert.equal(response.status, 304);
    assert.equal(await response.text(), "");
    assert.equal(response.headers.get("etag"), '"v7"');
    assert.equal(response.headers.get("cache-control"), `private, max-age=${PHOTO_IMAGE_CACHE_SECONDS}`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(world.calls.lookups, [id]);
  });

  it("sends the whole file when the browser's tag is out of date", async () => {
    const world = setup({ rows: { [id]: row }, objects: { [keys.display]: stored("new", '"v8"') } });
    const response = await serve(get("/x", { "if-none-match": '"v7"' }), id, "display", world);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "new");
  });

  it("does not answer 304 to someone who may no longer see the photograph", async () => {
    const world = setup({ rows: {}, objects: { [keys.display]: stored("d", '"v7"') } });
    const response = await serve(get("/x", { "if-none-match": '"v7"' }), id, "display", world);
    assert.equal(response.status, 404);
  });
});

describe("a thumbnail that does not exist yet", () => {
  it("shows the display file in its place and makes the browser ask again each time", async () => {
    const old: PhotoKeyRow = { display_key: legacyDisplayKey(id), thumb_key: null, master_key: keys.master };
    const world = setup({ rows: { [id]: old }, objects: { [legacyDisplayKey(id)]: stored("big") } });
    const response = await serve(get(photoImagePath(id, "thumb")), id, "thumb", world);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "big");
    assert.equal(response.headers.get("cache-control"), "private, no-cache");
    assert.deepEqual(world.calls.reads, [legacyDisplayKey(id)]);
  });
});

describe("how the route file is wired", () => {
  const route = readFileSync(join(import.meta.dirname, "../app/api/v1/photos/[id]/image/[variant]/route.ts"), "utf8");

  it("checks the sign-in and the glance cookie rule before anything else, with the member's own client", () => {
    assert.match(route, /authedClient\(request\)/);
    assert.match(route, /memberRequestAllows\(request, auth\.userId\)/);
    assert.match(route, /auth\.client\s*\.from\("photos"\)/);
    assert.doesNotMatch(route, /createServiceClient|SERVICE_ROLE|signedGetUrl/);
  });

  it("reads storage on the server and never hands out a storage address", () => {
    assert.match(route, /getPhotoObject\(workerEnv\(\), key\)/);
    assert.doesNotMatch(route, /redirect|signedGetUrl|X-Amz/i);
  });

  it("takes the id and copy from the address only, and exports only GET", () => {
    assert.match(route, /const \{ id, variant \} = await context\.params/);
    assert.match(route, /export async function GET/);
    assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
    assert.doesNotMatch(route, /searchParams|formData|request\.json/);
  });
});
