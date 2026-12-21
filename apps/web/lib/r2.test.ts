import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { CloudflareEnv } from "./env.ts";
import {
  deletePhotoObjects,
  getPhotoObject,
  imageContentType,
  legacyDisplayKey,
  legacyMasterKey,
  masterFormatOf,
  orientationFixKey,
  photoFileKeys,
  photoObjectKeys,
  R2_DELETE_BATCH,
  R2_DELETES_AT_ONCE,
  R2_DELETE_ATTEMPTS,
  storedDisplayKey,
  storedMasterKey,
  putPhotoObject,
  remoteR2Configured,
} from "./r2.ts";

// Named through the env type: R2Bucket is a generated global that a clean checkout does not have.
type Bucket = CloudflareEnv["PHOTOS_BUCKET"];

function env(partial: Partial<CloudflareEnv>): CloudflareEnv {
  return partial as CloudflareEnv;
}

const remote = env({
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET_NAME: "ajinkyans-photos",
});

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

  it("uses the remote bucket only when every R2 credential is set", () => {
    assert.equal(remoteR2Configured(remote), true);
    assert.equal(remoteR2Configured(env({ R2_ACCOUNT_ID: "account", R2_BUCKET_NAME: "ajinkyans-photos" })), false);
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
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it("reads from the bound bucket and passes on its tag and size", async () => {
    const body = new Response("bytes").body!;
    const asked: string[] = [];
    const bucket = {
      get: async (key: string) => {
        asked.push(key);
        return { body, httpEtag: '"abc"', size: 5 };
      },
    };
    const stored = await getPhotoObject(env({ PHOTOS_BUCKET: bucket as unknown as Bucket }), "photos/a/thumb.jpg");
    assert.deepEqual(asked, ["photos/a/thumb.jpg"]);
    assert.equal(stored?.etag, '"abc"');
    assert.equal(stored?.size, 5);
    assert.equal(stored?.body, body);
  });

  it("is nothing when the bound bucket has no such object", async () => {
    const bucket = { get: async () => null };
    assert.equal(await getPhotoObject(env({ PHOTOS_BUCKET: bucket as unknown as Bucket }), "photos/a/thumb.jpg"), null);
  });

  it("reads from the remote bucket with a signed request for exactly that key", async () => {
    const seen: { url: string; method: string; authorization: string | null }[] = [];
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      seen.push({ url: request.url, method: request.method, authorization: request.headers.get("authorization") });
      return new Response("bytes", { status: 200, headers: { etag: '"remote"', "content-length": "5" } });
    }) as typeof fetch;
    const stored = await getPhotoObject(remote, "photos/a/display.jpg");
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.method, "GET");
    assert.equal(seen[0]?.url, "https://account.r2.cloudflarestorage.com/ajinkyans-photos/photos/a/display.jpg");
    assert.match(seen[0]?.authorization ?? "", /^AWS4-HMAC-SHA256/);
    assert.equal(stored?.etag, '"remote"');
    assert.equal(stored?.size, 5);
  });

  it("is nothing when the remote bucket answers not found, and an error for any other failure", async () => {
    globalThis.fetch = (async () => new Response("", { status: 404 })) as typeof fetch;
    assert.equal(await getPhotoObject(remote, "photos/a/display.jpg"), null);
    globalThis.fetch = (async () => new Response("", { status: 500 })) as typeof fetch;
    await assert.rejects(() => getPhotoObject(remote, "photos/a/display.jpg"), /storage/);
  });
});

describe("saving a stored picture", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it("labels a JPEG as JPEG and a WebP as WebP, in the bound bucket", async () => {
    const puts: { key: string; type: string | undefined }[] = [];
    const bucket = {
      put: async (key: string, _body: unknown, options: { httpMetadata?: { contentType?: string } }) => {
        puts.push({ key, type: options.httpMetadata?.contentType });
      },
    };
    const bound = env({ PHOTOS_BUCKET: bucket as unknown as Bucket });
    await putPhotoObject(bound, "photos/a/thumb.jpg", new Uint8Array([1]));
    await putPhotoObject(bound, "photos/a/master.webp", new Uint8Array([1]));
    assert.deepEqual(puts, [
      { key: "photos/a/thumb.jpg", type: "image/jpeg" },
      { key: "photos/a/master.webp", type: "image/webp" },
    ]);
  });

  it("labels the same way in the remote bucket", async () => {
    const types: (string | null)[] = [];
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      types.push(new Request(input, init).headers.get("content-type"));
      return new Response("", { status: 200 });
    }) as typeof fetch;
    await putPhotoObject(remote, "photos/a/display.jpg", new Uint8Array([1]));
    assert.deepEqual(types, ["image/jpeg"]);
  });

  it("refuses to save a key that is not a picture", async () => {
    await assert.rejects(() => putPhotoObject(remote, "photos/a/page.html", new Uint8Array([1])), /storage/);
  });

  it("saves a photograph's orientation marker as JSON, and no other JSON file", async () => {
    const puts: { key: string; type: string | undefined }[] = [];
    const bucket = {
      put: async (key: string, _body: unknown, options: { httpMetadata?: { contentType?: string } }) => {
        puts.push({ key, type: options.httpMetadata?.contentType });
      },
    };
    const bound = env({ PHOTOS_BUCKET: bucket as unknown as Bucket });
    await putPhotoObject(bound, orientationFixKey("abc"), new Uint8Array([1]));
    assert.deepEqual(puts, [{ key: "photos/abc/orientation-fix.json", type: "application/json" }]);
    await assert.rejects(() => putPhotoObject(bound, "photos/abc/other.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(bound, "elsewhere/orientation-fix.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(bound, "photos/../orientation-fix.json", new Uint8Array([1])), /storage/);
    await assert.rejects(() => putPhotoObject(bound, "photos/a/b/orientation-fix.json", new Uint8Array([1])), /storage/);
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

describe("deleting stored files", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  const keys = (count: number) => Array.from({ length: count }, (_, index) => `photos/p${index}/thumb.jpg`);

  it("asks the bound bucket in groups no larger than the bucket accepts, and every key once", async () => {
    const asked: string[][] = [];
    const bucket = { delete: async (group: string[]) => void asked.push(group) };
    const all = keys(R2_DELETE_BATCH * 2 + 3);
    await deletePhotoObjects(env({ PHOTOS_BUCKET: bucket as unknown as Bucket }), all);
    assert.deepEqual(asked.map((group) => group.length), [R2_DELETE_BATCH, R2_DELETE_BATCH, 3]);
    assert.deepEqual(asked.flat(), all);
  });

  it("asks nothing when there is nothing to delete", async () => {
    let asked = 0;
    const bucket = { delete: async () => void (asked += 1) };
    await deletePhotoObjects(env({ PHOTOS_BUCKET: bucket as unknown as Bucket }), []);
    assert.equal(asked, 0);
  });

  it("fails when the bound bucket fails, so a caller can stop", async () => {
    const bucket = { delete: async () => Promise.reject(new Error("down")) };
    await assert.rejects(() => deletePhotoObjects(env({ PHOTOS_BUCKET: bucket as unknown as Bucket }), keys(1)));
  });

  it("sends one signed DELETE per key to the remote bucket, a few at a time, and a missing file counts as gone", async () => {
    const seen: { url: string; method: string; authorization: string | null }[] = [];
    let open = 0;
    let most = 0;
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      seen.push({ url: request.url, method: request.method, authorization: request.headers.get("authorization") });
      open += 1;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      open -= 1;
      return new Response(null, { status: seen.length % 2 === 0 ? 404 : 204 });
    }) as typeof fetch;
    const all = keys(R2_DELETES_AT_ONCE * 3 + 1);
    await deletePhotoObjects(remote, all);
    assert.equal(seen.length, all.length);
    assert.ok(seen.every((call) => call.method === "DELETE" && /^AWS4-HMAC-SHA256/.test(call.authorization ?? "")));
    assert.deepEqual(seen.map((call) => call.url).sort(), all.map((key) => `https://account.r2.cloudflarestorage.com/ajinkyans-photos/${key}`).sort());
    assert.ok(most <= R2_DELETES_AT_ONCE, `at most ${R2_DELETES_AT_ONCE} at once, saw ${most}`);
  });

  it("fails when the remote bucket refuses a delete, or cannot be reached, instead of saying it is done", async () => {
    globalThis.fetch = (async () => new Response("", { status: 403 })) as typeof fetch;
    await assert.rejects(() => deletePhotoObjects(remote, keys(2)), /storage/);
    globalThis.fetch = (async () => Promise.reject(new TypeError("offline"))) as typeof fetch;
    await assert.rejects(() => deletePhotoObjects(remote, keys(2)));
  });

  it("tries a failing delete at most R2_DELETE_ATTEMPTS times, so account deletion can count its subrequests", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("", { status: 503 });
    }) as typeof fetch;
    await assert.rejects(() => deletePhotoObjects(remote, keys(1)), /storage/);
    assert.equal(calls, R2_DELETE_ATTEMPTS);
  });
});
