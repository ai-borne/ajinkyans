import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { CAPTURE_DAY_FIELD, DB_ERROR_CODES, MAX_COPY_BYTES, MAX_PHOTOS_PER_POST, MAX_TAGS_PER_PHOTO, MAX_UPLOAD_REQUEST_BYTES, PHOTO_IMAGE_VARIANTS, UPLOAD_BURST_LIMIT, cleanJpeg } from "@ajinkyans/core";
import { apiErrors } from "../content/api.ts";
import { FREE_PLAN_SUBREQUESTS } from "./account-delete.ts";
import { quarterFile, withExifOrientation } from "./image-fixtures.ts";
import { R2_ATTEMPTS } from "./r2.ts";
import { REFUSAL } from "./upload-failure.ts";
import { uploadPhoto } from "./upload-photo.ts";
import { fullTags, goodCopies, memberId, postId, postKey, savedId, setup, uploadKey, uploadRequest, type Scenario } from "./upload-photo-fixtures.ts";

// Integration: the real upload steps and the real pieces they use, over a made-up internet and bucket (upload-photo-fixtures.ts).

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function send(scenario: Scenario = {}, request = uploadRequest()) {
  const made = setup(scenario);
  globalThis.fetch = made.internet as typeof fetch;
  const response = await uploadPhoto(request, made.world);
  return { ...made, status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const wrote = (log: string[]) => log.some((line) => /^R2 put|POST database\.test\/rest\/v1\/photos$/.test(line));

describe("saving a photograph the phone has resized", () => {
  it("stores the three copies, saves the row with the master's size and the day it was taken, and clears it", async () => {
    const { status, body, stored, inserted, marks } = await send();
    assert.equal(status, 200);
    assert.equal(body.moderation, "clear");
    const id = String(body.id);
    assert.deepEqual([...stored.keys()].sort(), ["display", "master", "thumb"].map((name) => `photos/${id}/${name}.jpg`));
    assert.equal(inserted.length, 1);
    const row = inserted[0]!;
    assert.deepEqual(
      { width: row.width, height: row.height, on: row.capture_on, year: row.capture_year, status: row.moderation_status, by: row.uploader_id },
      { width: 64, height: 48, on: "1998-06-21", year: 1998, status: "pending", by: memberId },
    );
    assert.deepEqual([row.thumb_key, row.display_key, row.master_key], ["thumb", "display", "master"].map((name) => `photos/${id}/${name}.jpg`));
    assert.deepEqual(marks, ["clear"]);
  });

  it("stores cleaned bytes: EXIF and anything after the picture never reach storage, even from a phone that sends them", async () => {
    const tagged = Buffer.concat([withExifOrientation(goodCopies.master, 6), Buffer.from("<script>")]);
    const { status, stored } = await send({}, uploadRequest({ copies: { master: tagged, display: tagged, thumb: tagged } }));
    assert.equal(status, 200);
    for (const bytes of stored.values()) assert.deepEqual(Buffer.from(bytes), Buffer.from(cleanJpeg(goodCopies.master)!.bytes));
  });

  it("saves a photograph without a date when the day is missing or made up", async () => {
    for (const day of [null, "2999-01-01", "yesterday"]) {
      const { status, inserted } = await send({}, uploadRequest({ fields: { [CAPTURE_DAY_FIELD]: day } }));
      assert.equal(status, 200);
      assert.deepEqual([inserted[0]!.capture_on, inserted[0]!.capture_year], [null, null]);
    }
  });
});

describe("the post a photograph goes in", () => {
  const words = { occasionNote: "Sports day", schoolNumbers: "" };

  it("is asked for by the phone's key, with the caption and the details once, before anything is stored", async () => {
    const { status, joined, inserted, log } = await send({}, uploadRequest({ fields: { ...words, position: "3" } }));
    assert.equal(status, 200);
    assert.deepEqual(joined, [{ p_post_key: postKey, p_caption: "Sports day", p_batch_year: 2002, p_house: "karve", p_occasion: "reunion" }]);
    assert.deepEqual([inserted[0]!.post_id, inserted[0]!.position], [postId, 3]);
    assert.ok(!("occasion_note" in inserted[0]!), "the caption is the post's: the photograph's old column is about to go");
    assert.ok(log.findIndex((line) => line.endsWith("/join_post")) < log.findIndex((line) => line.startsWith("R2 put")));
  });

  it("has its caption tidied, and is not refused for what cannot be seen in it", async () => {
    const captions = async (occasionNote: string) => (await send({}, uploadRequest({ fields: { ...words, occasionNote } }))).joined.map((post) => post.p_caption);
    assert.deepEqual(await captions(`किल्ले\u202E अजिंक्यतारा \u{1F3F0}${"\u200B".repeat(400)}`), ["किल्ले अजिंक्यतारा \u{1F3F0}"]);
    assert.deepEqual(await captions("\u200B\u2060"), [null]);
  });

  it("is the photograph's own for a page opened before posts, which sends no key: the caption is kept and a retry finds the same post", async () => {
    const { status, joined, inserted } = await send({}, uploadRequest({ fields: { ...words, postKey: null, position: null } }));
    assert.equal(status, 200);
    assert.deepEqual(joined.map((post) => [post.p_post_key, post.p_caption]), [[uploadKey, "Sports day"]]);
    assert.deepEqual([inserted[0]!.post_id, inserted[0]!.position, "occasion_note" in inserted[0]!], [postId, 0, false]);
  });

  it("is still one of its own when the page sends no key of any kind", async () => {
    const { status, joined, inserted } = await send({}, uploadRequest({ fields: { ...words, uploadKey: null, postKey: null, position: null } }));
    assert.deepEqual([status, joined.length, inserted[0]!.post_id, inserted[0]!.upload_key], [200, 1, postId, null]);
    assert.match(String(joined[0]!.p_post_key), /^[0-9a-f-]{36}$/);
  });

  it("refuses the photograph, and stores nothing, when the post has been removed or too many were started", async () => {
    const gone = await send({ postGone: true });
    assert.deepEqual([gone.status, gone.body.error, gone.stored.size, gone.inserted.length], [400, apiErrors.postGone, 0, 0]);
    const busy = await send({ joinRefuses: DB_ERROR_CODES.tooMany });
    assert.deepEqual([busy.status, busy.body.error, busy.stored.size], [429, apiErrors.burst, 0]);
    const odd = await send({ joinRefuses: "42501" });
    assert.deepEqual([odd.status, odd.body.error, odd.stored.size], [400, apiErrors.saveFailed, 0]);
  });

  it("says so when the post already holds all it may, and leaves no file behind", async () => {
    const { status, body, stored } = await send({ insertRefuses: DB_ERROR_CODES.postFull });
    assert.deepEqual([status, body.error, stored.size], [400, apiErrors.postFull, 0]);
  });

  it("is never asked for by a member who may not upload, or for a retry that is already saved", async () => {
    for (const scenario of [{ status: "pending" }, { burst: UPLOAD_BURST_LIMIT }, { saved: true }]) assert.equal((await send(scenario)).joined.length, 0);
  });
});

describe("the limits of the Workers Free plan", () => {
  it("stays under 50 subrequests with every tag used and every tagged member emailed", async () => {
    const { status, log } = await send({ tagged: MAX_TAGS_PER_PHOTO }, uploadRequest({ fields: { schoolNumbers: fullTags } }));
    assert.equal(status, 200);
    assert.equal(log.filter((line) => line.endsWith("/claim_tag_emails")).length, 1);
    assert.equal(log.filter((line) => line.includes("resend")).length, 1);
    assert.equal(log.length, 18, log.join("\n"));
    assert.ok(log.length < FREE_PLAN_SUBREQUESTS);
  });

  it("stays under it even when every file has to be written twice", async () => {
    const { status, log, stored } = await send({ tagged: MAX_TAGS_PER_PHOTO, storageStumbles: true }, uploadRequest({ fields: { schoolNumbers: fullTags } }));
    assert.deepEqual([status, stored.size], [200, PHOTO_IMAGE_VARIANTS.length]);
    assert.equal(log.filter((line) => line.startsWith("R2 put")).length, PHOTO_IMAGE_VARIANTS.length * R2_ATTEMPTS);
    assert.ok(log.length < FREE_PLAN_SUBREQUESTS, log.join("\n"));
  });

  it("makes 15 subrequests with no tags, and never touches the tag tables", async () => {
    const { log } = await send();
    assert.equal(log.length, 15, log.join("\n"));
    assert.ok(!log.some((line) => /tag/.test(line)));
  });

  it("goes through three copies of the largest size in a few milliseconds", () => {
    const big = new Uint8Array(MAX_COPY_BYTES.master).fill(7);
    big.set(goodCopies.master.subarray(0, goodCopies.master.length - 2));
    big.set([0xff, 0xd9], big.length - 2);
    const started = performance.now();
    assert.ok(cleanJpeg(big));
    assert.ok(performance.now() - started < 100);
  });
});

describe("the photo check looks at every copy", () => {
  it("asks about all three, because a dishonest phone can send three different pictures", async () => {
    const copies = { master: quarterFile(64, 48, "jpeg"), display: withoutLastRow(), thumb: withoutLastRow(2) };
    const { checked, stored } = await send({}, uploadRequest({ copies }));
    assert.equal(checked.length, PHOTO_IMAGE_VARIANTS.length);
    assert.deepEqual(new Set(checked), new Set([...stored.values()].map((bytes) => Buffer.from(bytes).toString("base64"))));
  });

  it("holds the photograph when any one copy is not clean, or cannot be checked", async () => {
    for (const nudity of [[0.9, 0, 0], [0, 0.9, 0], [0, 0, 0.9], [null, 0, 0], [0, null, 0], [0, 0, null]]) {
      const { status, body, marks } = await send({ nudity });
      assert.equal(status, 200);
      assert.equal(body.moderation, "quarantined", String(nudity));
      assert.deepEqual(marks, ["quarantined"]);
    }
  });
});

// The same size as the good copies, with other bytes: another JPEG quality is not offered, so a restart block is added.
function withoutLastRow(restarts = 1): Uint8Array {
  const file = goodCopies.master;
  const block = Array.from({ length: restarts }, () => [0xff, 0xdd, 0, 4, 0, 0]).flat();
  return Uint8Array.from([...file.subarray(0, 2), ...block, ...file.subarray(2)]);
}

describe("refusing what a phone should not send", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  const refused: [string, Parameters<typeof uploadRequest>[0], string][] = [
    ["a missing copy, as an old open page would send", { copies: { thumb: null } }, apiErrors.outdatedPage],
    ["a file that is not a JPEG", { copies: { master: png } }, apiErrors.badImage],
    ["an SVG named as a JPEG", { copies: { display: svg } }, apiErrors.badImage],
    ["a JPEG named as another type", { type: "image/svg+xml" }, apiErrors.badImage],
    ["a copy over its byte limit", { copies: { thumb: new Uint8Array(MAX_COPY_BYTES.thumb + 1) } }, apiErrors.tooLarge],
    ["a small copy that does not match the master's size", { copies: { thumb: quarterFile(48, 64, "jpeg") } }, apiErrors.badImage],
    ["a broken upload key", { fields: { uploadKey: "mine" } }, apiErrors.badUploadKey],
    ["a broken post key", { fields: { postKey: "mine" } }, apiErrors.badUploadKey],
    ["a post key with no place in the post", { fields: { position: null } }, apiErrors.badUploadKey],
    ["a place past the end of any post", { fields: { position: String(MAX_PHOTOS_PER_POST) } }, apiErrors.badUploadKey],
  ];
  for (const [name, options, error] of refused) {
    it(`refuses ${name}, and writes nothing`, async () => {
      const { status, body, log } = await send({}, uploadRequest(options));
      assert.deepEqual({ status, body }, { status: 400, body: { error } });
      assert.ok(!wrote(log), log.join("\n"));
    });
  }

  it("refuses a request that says it is too big before reading it, and one that is no form", async () => {
    const big = await send({}, uploadRequest({ headers: { "content-length": String(MAX_UPLOAD_REQUEST_BYTES + 1) } }));
    assert.deepEqual([big.status, big.body.error], [413, apiErrors.tooLarge]);
    const words = await send({}, new Request("http://localhost/api/v1/uploads", { method: "POST", body: "words" }));
    assert.deepEqual([words.status, words.body.error], [400, apiErrors.outdatedPage]);
    assert.equal(big.log.length + words.log.length, 2, "only the sign-in was checked");
  });
});

describe("who may upload", () => {
  it("answers 401 to someone who is not signed in, before anything else", async () => {
    const { status, log } = await send({ signedIn: false });
    assert.equal(status, 401);
    assert.equal(log.length, 1);
  });

  it("takes a member's photograph with no bot check, and asks nobody about one", async () => {
    const { status, log } = await send();
    assert.equal(status, 200);
    assert.ok(!log.some((line) => line.includes("cloudflare")), log.join("\n"));
  });

  it("refuses a member who is not vouched for, and one who has sent too many, and writes nothing", async () => {
    const pending = await send({ status: "pending" });
    assert.deepEqual([pending.status, pending.body.error], [403, apiErrors.vouchRequired]);
    const busy = await send({ burst: UPLOAD_BURST_LIMIT });
    assert.deepEqual([busy.status, busy.body.error], [429, apiErrors.burst]);
    assert.ok(!wrote(pending.log) && !wrote(busy.log));
  });
});

describe("retries and failures", () => {
  it("gives a retry of a saved photograph that photograph, and stores, checks and sends nothing again", async () => {
    const { status, body, log } = await send({ saved: true, tagsThere: ["1204"] }, uploadRequest({ fields: { schoolNumbers: "1204" } }));
    assert.deepEqual({ status, body }, { status: 200, body: { id: savedId, moderation: "clear" } });
    assert.equal(log.length, 3, "sign-in, lookup, and a read of the numbers it has");
    assert.ok(!wrote(log) && !log.some((line) => line.startsWith("POST database.test/rest/v1/photo_tags")), log.join("\n"));
  });

  it("settles a lost race by removing its own files and returning the winner", async () => {
    const { status, body, stored } = await send({ raced: true });
    assert.deepEqual({ status, body }, { status: 200, body: { id: savedId, moderation: "clear" } });
    assert.equal(stored.size, 0);
  });

  it("marks details the member has to correct, so that the phone offers to send the photograph again", async () => {
    const { status, body, log } = await send({}, uploadRequest({ fields: { batchYear: "1200" } }));
    assert.deepEqual([status, body.reason], [400, REFUSAL.details]);
    assert.ok(!wrote(log));
  });

  it("leaves no file and no row when a copy cannot be stored", async () => {
    const { status, body, stored, inserted } = await send({ storageFails: "master.jpg" });
    assert.deepEqual({ status, body }, { status: 503, body: { error: apiErrors.storage } });
    assert.equal(stored.size + inserted.length, 0);
  });

  it("leaves no file when the row cannot be saved, and does not repeat the database's own words", async () => {
    const { status, body, stored } = await send({ insertFails: true });
    assert.deepEqual({ status, body }, { status: 503, body: { error: apiErrors.saveFailed } });
    assert.equal(stored.size, 0);
  });
});

describe("the emails to those who are tagged", () => {
  const sending = () => uploadRequest({ fields: { schoolNumbers: "1204, 1188" } });
  const emailing = (line: string) => line.includes("tag_email") || line.includes("resend");

  it("go only once the picture check has said clear, and that is saved", async () => {
    const { body, log } = await send({ tagged: 2 }, sending());
    assert.equal(body.moderation, "clear");
    const [scored, marked, claimed, emailed] = [/^AI$/, /^PATCH .*\/photos$/, /claim_tag_emails$/, /resend/].map((step) => log.findLastIndex((line) => step.test(line)));
    assert.ok(scored! >= 0 && scored! < marked! && marked! < claimed! && claimed! < emailed!, log.join("\n"));
  });

  it("do not go for a photograph that is held, or that nobody could check", async () => {
    for (const nudity of [[1, 0, 0], [null, null, null]]) {
      const { body, log } = await send({ tagged: 2, nudity }, sending());
      assert.equal(body.moderation, "quarantined");
      assert.ok(!log.some(emailing), log.join("\n"));
    }
  });
});

describe("school numbers that are not saved with a photograph", () => {
  const sending = () => uploadRequest({ fields: { schoolNumbers: "1204, 1188" } });

  it("are said in the answer, with the photograph still added and nobody emailed", async () => {
    const { status, body, marks, log } = await send({ tagsFail: true, tagged: 2 }, sending());
    assert.deepEqual([status, body.tagsNotSaved, body.moderation, marks], [200, true, "clear", ["clear"]]);
    assert.ok(!JSON.stringify(body).includes("internal detail"));
    assert.ok(!log.some((line) => line.includes("tag_email") || line.includes("resend")), log.join("\n"));
  });

  it("are not mentioned when they were saved, or when none were sent", async () => {
    for (const made of [await send({}, sending()), await send({ tagsFail: true })]) assert.ok(!("tagsNotSaved" in made.body));
  });

  it("are said to a retry too, and to the loser of a race, whose first answer may never have arrived", async () => {
    for (const scenario of [{ saved: true }, { raced: true }]) {
      assert.equal((await send({ ...scenario, tagsThere: ["1204"] }, sending())).body.tagsNotSaved, true);
      assert.ok(!("tagsNotSaved" in (await send({ ...scenario, tagsThere: ["1204", "1188"] }, sending())).body));
    }
  });
});
