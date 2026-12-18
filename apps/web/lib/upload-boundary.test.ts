import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { megabytes } from "./megabytes.ts";

describe("shrink boundary", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("keeps image work out of the hook and the server limit in place", () => {
    const hook = read("view-models/use-upload.ts");
    const route = read("app/api/v1/uploads/route.ts");
    const gate = read("lib/upload-gate.ts");
    assert.match(hook, /prepareUpload\(file, shrinkImage\)/);
    assert.doesNotMatch(hook, /MAX_UPLOAD_BYTES|createImageBitmap|canvas|toBlob/);
    assert.match(route, /file\.size > MAX_UPLOAD_BYTES/);
    assert.match(gate, /input\.size > MAX_UPLOAD_BYTES \|\| input\.bytes\.byteLength > MAX_UPLOAD_BYTES/);
    assert.match(gate, /detectImageKind\(input\.bytes\)/);
    assert.match(gate, /looksLikeSvg\(input\.bytes\)/);
  });

  it("keeps the picture sizes and limits in one place", () => {
    const codec = read("view-models/image-codec.ts");
    const sizes = read("lib/image-sizes.ts");
    const encode = read("lib/image-encode.ts");
    const plan = read("lib/shrink-plan.ts");
    for (const edge of ["MASTER_MAX_EDGE", "DISPLAY_MAX_EDGE", "THUMB_MAX_EDGE"]) assert.match(sizes, new RegExp(edge));
    assert.match(encode, /DERIVED_JPEG_QUALITY/);
    assert.doesNotMatch(sizes + encode, /\b(4096|1600|480|80)\b/);
    assert.match(sizes, /MAX_DIMENSION/);
    assert.match(sizes, /MAX_PIXELS/);
    assert.doesNotMatch(plan + codec, /\b(4096|3200|2400|1600|0\.92|0\.82|0\.72)\b/);
    assert.match(codec, /MAX_SHRINK_SOURCE_PIXELS/);
    assert.match(codec, /blob\.type === type/);
  });

  it("splits the sums from the encoder, and the old single file is gone", () => {
    assert.throws(() => read("lib/images.ts"), /ENOENT/);
    assert.doesNotMatch(read("lib/image-sizes.ts"), /photon/i);
    assert.match(read("lib/image-encode.ts"), /@cf-wasm\/photon/);
    assert.match(read("lib/image-encode.ts"), /from "\.\/image-sizes"/);
  });

  it("writes only raster output and never markup", () => {
    const codec = read("view-models/image-codec.ts");
    assert.doesNotMatch(codec, /innerHTML|dangerouslySetInnerHTML|svg|eval\(|new Function/i);
    assert.doesNotMatch(codec, /console\./);
  });

  it("keeps the ten megabyte sentence out of the phone copy", () => {
    assert.equal(copy.upload.tooLarge(100), "Photographs must be 100 MB or smaller");
    assert.equal(copy.upload.shrinkFailed, "This photograph could not be made small enough to add");
    const source = read("content/copy/upload.ts");
    assert.doesNotMatch(source, /tooLarge: "/);
  });

  it("builds the server's size sentences from the one upload limit", () => {
    const limit = megabytes(MAX_UPLOAD_BYTES);
    assert.equal(apiErrors.tooLarge, `Photographs must be ${limit} MB or smaller`);
    assert.equal(apiErrors.badImage, `Use a JPEG, PNG, or WebP photograph under ${limit} MB`);
    assert.doesNotMatch(read("content/api.ts"), /\b10 MB\b/);
  });
});

describe("retry boundary", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("sends only photographs that are not added, and remembers the added ones between attempts", () => {
    const hook = read("view-models/use-upload.ts");
    assert.match(hook, /pendingItems\(items, rows\)/);
    assert.match(hook, /runUploadAttempt\(\{\s*items: snapshot,\s*rows,/);
    assert.match(hook, /keepFinishedRows\(/);
    assert.match(hook, /onSaved: \(id, accepted\) => saved\.current\.set\(id, accepted\)/);
    assert.match(hook, /settleAttempt\(\{/);
    assert.match(hook, /addSelection\(itemsRef\.current, incoming, floor\)/);
    assert.match(hook, /stampFloor\.current = nextStamp\(/);
    assert.match(hook, /uploadOutcome\(\[\.\.\.saved\.current\.values\(\)\]\)/);
    const submit = hook.slice(hook.indexOf("async function onSubmit"), hook.indexOf("function finish"));
    assert.ok(submit.length > 0);
    assert.doesNotMatch(submit, /setRows\(\[\]\)|runUploadQueue|saved\.current\.clear/);
  });

  it("tells the member what failed and what a retry does, and lets a member skip a failed photograph", () => {
    const hook = read("view-models/use-upload.ts");
    assert.match(hook, /retryNotice\(\{/);
    assert.match(hook, /nothingLeftToSend\(/);
    assert.match(hook, /submitLabel\(\{/);
  });

  it("keeps the button wording in the view-model and the form presentational", () => {
    const form = read("components/upload-form.tsx");
    assert.match(form, /\{upload\.submitLabel\}/);
    assert.doesNotMatch(form, /copy\.upload\.(busy|submit|retry)/);
  });

  it("still verifies one fresh bot check for every photograph, on the server and in the hook", () => {
    const hook = read("view-models/use-upload.ts");
    const route = read("app/api/v1/uploads/route.ts");
    const post = hook.slice(hook.indexOf("async function postFile"), hook.indexOf("const pending"));
    assert.match(post, /await tokens\.nextToken\(\)/);
    assert.match(post, /form\.set\("turnstileToken", token\)/);
    assert.match(hook, /tokens\.begin\(pending\.length\)/);
    assert.match(hook, /finally \{\s*tokens\.end\(\)/);
    assert.match(route, /verifyTurnstile\(\{\s*token: form\.get\("turnstileToken"\),\s*action: "upload"/);
    assert.match(route, /if \(!allowed\) return json\(\{ error: apiErrors\.uploadCheckFailed \}, 403\)/);
    assert.doesNotMatch(route, /clearance|batchToken|skipTurnstile/i);
  });

  it("keeps the token pool free of storage, logging and server shortcuts", () => {
    const pool = read("view-models/upload-token.ts");
    assert.doesNotMatch(pool, /localStorage|sessionStorage|document\.cookie|console\.|fetch\(/);
  });
});

describe("duplicate-upload boundary", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const route = () => read("app/api/v1/uploads/route.ts");
  const at = (source: string, text: string) => {
    const index = source.indexOf(text);
    assert.ok(index >= 0, `missing: ${text}`);
    return index;
  };

  it("answers a retry before doing any storage, image, burst or tag work, and only after the bot check", () => {
    const source = route();
    const bot = at(source, "verifyTurnstile({");
    const key = at(source, "readUploadKey(form.get(\"uploadKey\"))");
    const lookup = at(source, "findSavedUpload(");
    for (const later of ["upload_burst_count", "encodePhoto(", "putPhotoObject(env", "deliverTagEmails("]) {
      assert.ok(bot < key && key < lookup && lookup < at(source, later), later);
    }
    assert.match(source, /if \(!key\.ok\) return json\(\{ error: apiErrors\.badUploadKey \}, 400\)/);
  });

  it("saves the key with the photograph, and settles a lost race by removing its own files and returning the winner", () => {
    const source = route();
    assert.match(source, /upload_key: key\.key/);
    const failure = source.slice(at(source, "if (error) {"), at(source, "if (assessed.fields.schoolNumbers.length"));
    assert.ok(at(failure, "deletePhotoObjects(env, written)") < at(failure, "isDuplicateKeyError(error.code)"));
    assert.match(failure, /findSavedUpload\(/);
    assert.match(failure, /replayResult\(/);
    assert.ok(at(failure, "replayResult(") < at(failure, "savedUploadError("));
  });

  it("looks a key up only among the member's own photographs, through their own signed-in client", () => {
    const lookup = read("lib/upload-replay.ts");
    assert.match(lookup, /\.eq\("uploader_id", userId\)/);
    assert.match(lookup, /\.eq\("upload_key", key\)/);
    assert.doesNotMatch(lookup, /createServiceClient|SERVICE_ROLE/);
    assert.match(route(), /findSavedUpload\(auth\.client, auth\.userId,/);
  });

  it("makes the phone send one key per photograph, keeps it across retries, and drops it with the photograph", () => {
    const hook = read("view-models/use-upload.ts");
    assert.match(hook, /uploadKeyFor\(keys\.current, id, /);
    assert.match(hook, /form\.set\("uploadKey", /);
    assert.match(hook, /keys\.current\.delete\(id\)/);
    assert.match(hook, /keys\.current\.clear\(\)/);
    const submit = hook.slice(hook.indexOf("async function onSubmit"), hook.indexOf("function finish"));
    assert.doesNotMatch(submit, /keys\.current\.clear/);
    assert.match(hook, /upload: \(file, body, id\) => postFile\(file, body, id, shared, headers\)/);
  });

  it("enforces the rule in the database, and the shape of the key lives in one place", () => {
    const migration = read("../../supabase/migrations/20261217120000_upload_idempotency.sql");
    assert.match(migration, /create unique index if not exists photos_uploader_upload_key_key\s+on photos \(uploader_id, upload_key\)\s+where upload_key is not null/);
    assert.match(read("lib/upload-replay.ts"), /uploadKeySchema/);
    assert.doesNotMatch(read("lib/upload-replay.ts"), /\[0-9a-f\]\{8\}/i);
    assert.match(apiErrors.badUploadKey, /Reload the page/);
  });
});

describe("three-copy upload boundary", () => {
  const root = join(import.meta.dirname, "..");
  const route = readFileSync(join(root, "app/api/v1/uploads/route.ts"), "utf8");
  const at = (text: string) => {
    const index = route.indexOf(text);
    assert.ok(index >= 0, `missing: ${text}`);
    return index;
  };

  it("makes all three copies from the one upload and refuses to save anything if that fails", () => {
    assert.match(route, /encoded = await encodePhoto\(bytes\)/);
    assert.ok(at("encodePhoto(bytes)") < at("putPhotoObject(env"));
    assert.match(route, /apiErrors\.unreadable/);
  });

  it("writes the thumbnail, the display file and the master, and remembers each one so a failure can remove them", () => {
    for (const copy of ["thumb", "display", "master"]) {
      assert.match(route, new RegExp(`putPhotoObject\\(env, keys\\.${copy}, encoded\\.${copy}\\);\\s*written\\.push\\(keys\\.${copy}\\)`));
    }
    assert.match(route, /deletePhotoObjects\(env, written\)/);
  });

  it("saves the thumbnail key and the master's width and height with the photograph, in the one insert", () => {
    const insert = route.slice(at('from("photos").insert({'), at("if (error) {"));
    assert.match(insert, /thumb_key: keys\.thumb/);
    assert.match(insert, /width: encoded\.width/);
    assert.match(insert, /height: encoded\.height/);
    assert.match(insert, /display_key: keys\.display/);
    assert.match(insert, /master_key: keys\.master/);
  });

  it("keeps the ten megabyte upload limit and checks the size before decoding", () => {
    assert.match(route, /file\.size > MAX_UPLOAD_BYTES/);
    assert.ok(at("file.size > MAX_UPLOAD_BYTES") < at("encodePhoto(bytes)"));
  });

  it("checks the photograph with the smaller display copy", () => {
    assert.match(route, /bytes: encoded\.display/);
  });

  it("hands out no storage link of its own", () => {
    assert.doesNotMatch(route, /signedGetUrl|signed/i);
  });
});
