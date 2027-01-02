import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { CloudflareEnv } from "./env.ts";
import {
  PHOTOS_FOLDER,
  deletePhotoObjects,
  listPhotoObjects,
  getPhotoObject,
  imageContentType,
  legacyDisplayKey,
  legacyMasterKey,
  masterFormatOf,
  orientationFixKey,
  photoFileKeys,
  photoObjectKeys,
  R2_ATTEMPTS,
  R2_DELETE_BATCH,
  storedDisplayKey,
  storedMasterKey,
  putPhotoObject,
} from "./r2.ts";

// Named through the env type: R2Bucket is a generated global that a clean checkout does not have.
type Bucket = CloudflareEnv["PHOTOS_BUCKET"];

function env(partial: Partial<CloudflareEnv>): CloudflareEnv {
  return partial as CloudflareEnv;
}

// The bucket is the only way the Worker reaches storage. A web request from any of these tests is a mistake.
const original = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = (async () => assert.fail("storage must not be reached over the web")) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
});

// What an old .dev.vars or an old Worker secret may still hold. It must change nothing.
const leftoverKeys = {
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET_NAME: "ajinkyans-photos",
};

const bound = (bucket: unknown) => env({ ...leftoverKeys, PHOTOS_BUCKET: bucket as Bucket });

describe("photo storage", () => {
  it("stores a thumbnail, a display and a master object for each photograph", () => {
    assert.deepEqual(photoObjectKeys("abc"), {
      thumb: "photos/abc/thumb.jpg",
      display: "photos/abc/display.jpg",
      master: "photos/abc/master.jpg",
    });
  });

  it("knows the master name from while the master was a lossless WebP, which older photographs keep", () => {
    assert.equal(legacyMasterKey("abc"), "photos/abc/master.webp");
  });
  it("accepts a stored master key only if it is one of the two built from the id", () => {
    assert.equal(storedMasterKey("abc", "photos/abc/master.jpg"), "photos/abc/master.jpg");
    assert.equal(storedMasterKey("abc", "photos/abc/master.webp"), "photos/abc/master.webp");
    for (const bad of ["photos/abc/thumb.jpg", "photos/xyz/master.jpg", "photos/xyz/master.webp", "photos/abc/master.png", "photos/../master.jpg", ""]) {
      assert.equal(storedMasterKey("abc", bad), null, bad);
    }
  });

  it("says how a master is encoded from its key alone, and nothing for any other key", () => {
    assert.equal(masterFormatOf("photos/abc/master.jpg"), "jpeg");
    assert.equal(masterFormatOf("photos/abc/master.webp"), "webp");
    assert.equal(masterFormatOf("photos/abc/master.png"), null);
    assert.equal(masterFormatOf(""), null);
  });

  it("serves a master as the type its key says, so a JPEG master and a WebP master each go out as what they are", () => {
    assert.equal(imageContentType(photoObjectKeys("abc").master), "image/jpeg");
    assert.equal(imageContentType(legacyMasterKey("abc")), "image/webp");
  });

  it("knows the display name used before the display copy became a JPEG", () => {
    assert.equal(legacyDisplayKey("abc"), "photos/abc/display.webp");
  });

  it("accepts a stored display key only if it is one of the two built from the id", () => {
    assert.equal(storedDisplayKey("abc", "photos/abc/display.jpg"), "photos/abc/display.jpg");
    assert.equal(storedDisplayKey("abc", "photos/abc/display.webp"), "photos/abc/display.webp");
    for (const bad of ["photos/abc/thumb.jpg", "photos/xyz/display.jpg", "photos/abc/display.png", ""]) {
      assert.equal(storedDisplayKey("abc", bad), null, bad);
    }
  });
});

describe("the orientation marker's address", () => {
  it("is built from the photograph's id, beside its picture files", () => {
    assert.equal(orientationFixKey("abc"), "photos/abc/orientation-fix.json");
    assert.equal("orientationFix" in photoObjectKeys("abc"), false, "it is not one of the photograph's pictures");
  });

  it("is never a picture, so no image route can serve it", () => {
    assert.equal(imageContentType(orientationFixKey("abc")), null);
    assert.equal(storedDisplayKey("abc", orientationFixKey("abc")), null);
  });
});

describe("the type a stored picture is served as", () => {
  it("comes from the key's ending, never from anything stored with the file", () => {
    assert.equal(imageContentType("photos/abc/thumb.jpg"), "image/jpeg");
    assert.equal(imageContentType("photos/abc/display.jpg"), "image/jpeg");
    assert.equal(imageContentType("photos/abc/display.webp"), "image/webp");
    assert.equal(imageContentType("photos/abc/master.webp"), "image/webp");
  });

  it("is nothing for any key that does not end in a picture type", () => {
    for (const key of ["photos/abc/page.html", "photos/abc/x.svg", "photos/abc/thumb", "photos/abc/thumb.jpg.html", ""]) {
      assert.equal(imageContentType(key), null, key);
    }
  });
});

describe("reading a stored picture on the server", () => {
  it("reads from the bound bucket and passes on its tag and size", async () => {
    const body = new Response("bytes").body!;
    const asked: string[] = [];
    const bucket = {
      get: async (key: string) => {
        asked.push(key);
        return { body, httpEtag: '"abc"', size: 5 };
      },
    };
    const stored = await getPhotoObject(bound(bucket), "photos/a/thumb.jpg");
    assert.deepEqual(asked, ["photos/a/thumb.jpg"]);
    assert.equal(stored?.etag, '"abc"');
    assert.equal(stored?.size, 5);
    assert.equal(stored?.body, body);
  });

  it("is nothing when the bound bucket has no such object", async () => {
    const bucket = { get: async () => null };
    assert.equal(await getPhotoObject(bound(bucket), "photos/a/thumb.jpg"), null);
  });

  it("tries a failing read once more, then fails, so one dropped call does not lose a picture", async () => {
    let calls = 0;
    const flaky = { get: async () => ((calls += 1) === 1 ? Promise.reject(new Error("down")) : null) };
    assert.equal(await getPhotoObject(bound(flaky), "photos/a/thumb.jpg"), null);
    assert.equal(calls, 2);
    calls = 0;
    const down = { get: async () => ((calls += 1), Promise.reject(new Error("down"))) };
    await assert.rejects(() => getPhotoObject(bound(down), "photos/a/thumb.jpg"));
    assert.equal(calls, R2_ATTEMPTS);
  });
});

describe("saving a stored picture", () => {
  it("labels a JPEG as JPEG and a WebP as WebP, in the bound bucket", async () => {
    const puts: { key: string; type: string | undefined }[] = [];
    const bucket = {
      put: async (key: string, _body: unknown, options: { httpMetadata?: { contentType?: string } }) => {
        puts.push({ key, type: options.httpMetadata?.contentType });
      },
    };
    const worker = bound(bucket);
    await putPhotoObject(worker, "photos/a/thumb.jpg", new Uint8Array([1]));
    await putPhotoObject(worker, "photos/a/master.webp", new Uint8Array([1]));
    assert.deepEqual(puts, [
      { key: "photos/a/thumb.jpg", type: "image/jpeg" },
      { key: "photos/a/master.webp", type: "image/webp" },
    ]);
  });

  it("tries a failing write once more with the same key and bytes, then fails", async () => {
    const tried: { key: string; body: unknown }[] = [];
    const down = { put: async (key: string, body: unknown) => (tried.push({ key, body }), Promise.reject(new Error("down"))) };
    const bytes = new Uint8Array([1, 2]);
    await assert.rejects(() => putPhotoObject(bound(down), "photos/a/thumb.jpg", bytes));
    assert.deepEqual(tried, Array.from({ length: R2_ATTEMPTS }, () => ({ key: "photos/a/thumb.jpg", body: bytes })));
  });

  it("refuses to save a key that is not a picture", async () => {
    await assert.rejects(() => putPhotoObject(bound({}), "photos/a/page.html", new Uint8Array([1])), /storage/);
  });

  it("saves a photograph's orientation marker as JSON, and no other JSON file", async () => {
    const puts: { key: string; type: string | undefined }[] = [];
    const bucket = {
      put: async (key: string, _body: unknown, options: { httpMetadata?: { contentType?: string } }) => {
        puts.push({ key, type: options.httpMetadata?.contentType });
      },
    };
    const worker = bound(bucket);
    await putPhotoObject(worker, orientationFixKey("abc"), new Uint8Array([1]));
    assert.deepEqual(puts, [{ key: "photos/abc/orientation-fix.json", type: "application/json" }]);
    await assert.rejects(() => putPhotoObject(worker, "photos/abc/other.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(worker, "elsewhere/orientation-fix.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(worker, "photos/../orientation-fix.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(worker, "photos/a/b/orientation-fix.json", new Uint8Array([1])), /storage/);
  });
});

describe("every file a photograph may have", () => {
  it("is its three pictures, the old WebP display and master copies and the repair marker, each built from the id alone", () => {
    assert.deepEqual(photoFileKeys("abc"), [
      "photos/abc/thumb.jpg",
      "photos/abc/display.jpg",
      "photos/abc/display.webp",
      "photos/abc/master.jpg",
      "photos/abc/master.webp",
      "photos/abc/orientation-fix.json",
    ]);
    for (const key of [...Object.values(photoObjectKeys("abc")), legacyDisplayKey("abc"), legacyMasterKey("abc"), orientationFixKey("abc")]) {
      assert.ok(photoFileKeys("abc").includes(key), key);
    }
  });
});

describe("listing stored files", () => {
  it("asks for photographs' files alone, after a name, and tries once more when the bucket fails", async () => {
    const asked: unknown[] = [];
    const objects = [{ key: "photos/p1/thumb.jpg", uploaded: new Date(0) }];
    const bucket = { list: async (which: object) => (asked.push(which), asked.length === 1 ? Promise.reject(new Error("down")) : { objects, truncated: true }) };
    assert.deepEqual(await listPhotoObjects(bound(bucket), "photos/p0"), { objects, truncated: true });
    assert.deepEqual(asked[1], { prefix: PHOTOS_FOLDER, startAfter: "photos/p0" });
  });
});

describe("deleting stored files", () => {
  const keys = (count: number) => Array.from({ length: count }, (_, index) => `photos/p${index}/thumb.jpg`);

  it("asks the bound bucket in groups no larger than the bucket accepts, and every key once", async () => {
    const asked: string[][] = [];
    const bucket = { delete: async (group: string[]) => void asked.push(group) };
    const all = keys(R2_DELETE_BATCH * 2 + 3);
    await deletePhotoObjects(bound(bucket), all);
    assert.deepEqual(asked.map((group) => group.length), [R2_DELETE_BATCH, R2_DELETE_BATCH, 3]);
    assert.deepEqual(asked.flat(), all);
  });

  it("asks nothing when there is nothing to delete", async () => {
    let asked = 0;
    const bucket = { delete: async () => void (asked += 1) };
    await deletePhotoObjects(bound(bucket), []);
    assert.equal(asked, 0);
  });

  it("fails when the bound bucket fails, so a caller can stop", async () => {
    const bucket = { delete: async () => Promise.reject(new Error("down")) };
    await assert.rejects(() => deletePhotoObjects(bound(bucket), keys(1)));
  });

  it("tries a failing delete at most R2_ATTEMPTS times, so account deletion can count its subrequests", async () => {
    let calls = 0;
    const bucket = { delete: async () => ((calls += 1), Promise.reject(new Error("down"))) };
    await assert.rejects(() => deletePhotoObjects(bound(bucket), keys(2)));
    assert.equal(calls, R2_ATTEMPTS);
  });
});
