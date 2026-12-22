import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getPhotoObjectOverS3, putPhotoObjectOverS3, type R2Credentials } from "./r2-s3.ts";

const credentials: R2Credentials = {
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET_NAME: "ajinkyans-photos",
};

type Seen = { url: string; method: string; authorization: string; type: string | null };

describe("storage over the signed web API, for the repair command", () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  function answerWith(answer: () => Response): Seen[] {
    const seen: Seen[] = [];
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      const { url, method, headers } = new Request(input, init);
      seen.push({ url, method, authorization: headers.get("authorization") ?? "", type: headers.get("content-type") });
      return answer();
    }) as typeof fetch;
    return seen;
  }

  it("reads with one signed request for exactly that key", async () => {
    const seen = answerWith(() => new Response("bytes", { status: 200, headers: { etag: '"remote"', "content-length": "5" } }));
    const stored = await getPhotoObjectOverS3(credentials, "photos/a/display.jpg");
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.method, "GET");
    assert.equal(seen[0]?.url, "https://account.r2.cloudflarestorage.com/ajinkyans-photos/photos/a/display.jpg");
    assert.match(seen[0]?.authorization ?? "", /^AWS4-HMAC-SHA256/);
    assert.equal(stored?.etag, '"remote"');
    assert.equal(stored?.size, 5);
  });

  it("is nothing when there is no such file, and an error for any other failure", async () => {
    answerWith(() => new Response("", { status: 404 }));
    assert.equal(await getPhotoObjectOverS3(credentials, "photos/a/display.jpg"), null);
    answerWith(() => new Response("", { status: 403 }));
    await assert.rejects(() => getPhotoObjectOverS3(credentials, "photos/a/display.jpg"), /storage/);
  });

  it("saves with a signed PUT labelled by the key alone, and fails when it is refused", async () => {
    const seen = answerWith(() => new Response("", { status: 200 }));
    await putPhotoObjectOverS3(credentials, "photos/a/display.jpg", new Uint8Array([1]));
    assert.deepEqual([seen[0]?.method, seen[0]?.type], ["PUT", "image/jpeg"]);
    assert.match(seen[0]?.authorization ?? "", /^AWS4-HMAC-SHA256/);
    answerWith(() => new Response("", { status: 403 }));
    await assert.rejects(() => putPhotoObjectOverS3(credentials, "photos/a/display.jpg", new Uint8Array([1])), /storage/);
  });

  it("refuses a key that is not a picture or a marker before sending anything", async () => {
    const seen = answerWith(() => new Response("", { status: 200 }));
    await assert.rejects(() => putPhotoObjectOverS3(credentials, "photos/a/page.html", new Uint8Array([1])), /storage/);
    assert.equal(seen.length, 0);
  });
});
