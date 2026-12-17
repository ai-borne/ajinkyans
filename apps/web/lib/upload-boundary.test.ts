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
    const images = read("lib/images.ts");
    const plan = read("lib/shrink-plan.ts");
    assert.match(images, /MASTER_MAX_EDGE/);
    assert.match(images, /DISPLAY_MAX_EDGE/);
    assert.doesNotMatch(images, /\b(4096|1600)\b/);
    assert.doesNotMatch(plan + codec, /\b(4096|3200|2400|1600|0\.92|0\.82|0\.72)\b/);
    assert.match(codec, /MAX_SHRINK_SOURCE_PIXELS/);
    assert.match(codec, /blob\.type === type/);
  });

  it("writes only raster output and never markup", () => {
    const codec = read("view-models/image-codec.ts");
    assert.doesNotMatch(codec, /innerHTML|dangerouslySetInnerHTML|svg|eval\(|new Function/i);
    assert.doesNotMatch(codec, /console\./);
  });

  it("keeps the ten megabyte sentence out of the phone copy", () => {
    assert.equal(copy.upload.tooLarge(100), "Photographs must be 100 MB or smaller");
    assert.equal(copy.upload.shrinkFailed, "This photograph could not be made small enough to add");
    const source = read("content/copy.ts");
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
