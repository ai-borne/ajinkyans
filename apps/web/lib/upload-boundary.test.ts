import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { readUploadHook } from "./upload-hook-source.ts";

// What each step of an upload does is tested by running it (upload-photo.test.ts, upload-form.test.ts, the core tests of
// jpeg and photo-copies, and e2e/photo-resize.spec.ts in a real browser). These guard only where the work is allowed to be.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const core = (file: string) => read(`../../packages/core/src/${file}`);

function sources(folder: string): string[] {
  return readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/(\.test\.tsx?|fixtures\.ts)$/.test(file))
    .map((file) => join(folder, file));
}

describe("resizing happens on the member's device", () => {
  it("never decodes a picture in the app: only the repair command and tests may reach the picture library", () => {
    const allowed = ["lib/image-encode.ts"];
    const files = ["app", "components", "lib", "view-models", "content"].flatMap(sources);
    assert.ok(files.length > 100);
    for (const file of [...files, "worker.ts", "middleware.ts"]) {
      if (allowed.includes(file)) continue;
      const imports = read(file).match(/^(import|export) (?!type ).*from ".*"/gm)?.join("\n") ?? "";
      assert.doesNotMatch(imports, /@cf-wasm\/photon|\/image-encode"|-fixtures(\.ts)?"/, file);
    }
    const manifest = JSON.parse(read("package.json")) as Record<"dependencies" | "devDependencies", Record<string, string>>;
    assert.equal("@cf-wasm/photon" in manifest.dependencies, false);
    assert.equal("@cf-wasm/photon" in manifest.devDependencies, true);
  });

  it("keeps picture work out of the hook, behind the one resizer an Android or iPhone app can replace", () => {
    const hook = readUploadHook(root);
    assert.match(hook, /prepareUpload\(file, \{\s*\.\.\.early\.opening\(id, \{ resize: resizePhoto, captureDay: \(chosen\) => captureDayOf\(chosen, \{ ready: recovery\.ready \}\) \}\),/);
    assert.match(hook, /createEarlyCopies\(\{ resize: resizePhoto,/);
    assert.doesNotMatch(hook, /createImageBitmap|canvas|toBlob/);
    for (const file of ["image-sizes.ts", "photo-resize.ts", "photo-copies.ts", "jpeg.ts", "photo-files.ts"]) {
      assert.doesNotMatch(core(file), /\b(document|window|navigator|canvas|createImageBitmap|Buffer)\b\s*[.(]/, file);
    }
  });

  it("keeps the picture sizes, qualities and limits in one place", () => {
    const users = [core("image-sizes.ts"), core("photo-resize.ts"), core("photo-copies.ts"), read("lib/photo-resizer.ts"), read("lib/image-encode.ts"), read("lib/upload-form.ts")];
    for (const source of users) assert.doesNotMatch(source, /\b(4096|3200|2400|1600|480|92|87|82|80|1024)\b/);
  });

  it("writes only raster output and never markup", () => {
    const resizer = read("lib/photo-resizer.ts");
    assert.doesNotMatch(resizer, /innerHTML|dangerouslySetInnerHTML|svg|eval\(|new Function|console\./i);
  });

  it("keeps the phone's own size sentence apart from the server's", () => {
    assert.equal(copy.upload.tooLarge(100), "Photographs must be 100 MB or smaller");
    assert.equal(copy.upload.shrinkFailed, "This photograph could not be made small enough to add");
    for (const sentence of [apiErrors.outdatedPage, apiErrors.tooLarge, apiErrors.badImage]) assert.match(sentence, /Reload the page and try again$/);
  });
});

describe("the decoder for a HEIC", () => {
  it("is known to one file that is run in a worker, so no page ever loads or runs it", () => {
    const users = ["app", "components", "lib", "view-models", "content"].flatMap(sources).filter((file) => /^import (?!type ).*"libheif-js/m.test(read(file)));
    assert.deepEqual(users.sort(), ["lib/heic-web-parts.ts", "lib/heic-worker.ts"]);
    assert.match(read("lib/heic-web-parts.ts"), /^import \w+ from "libheif-js\/[\w/.-]+\.wasm\?url";$/m);
  });

  it("is reached through the one interface an Android or iPhone app replaces, and fetched only then", () => {
    assert.match(read("lib/heic-decoder.ts"), /await import\("\.\/heic-web-parts"\)/);
    const others = ["app", "components", "lib", "view-models"].flatMap(sources).filter((file) => file !== "lib/heic-decoder.ts");
    for (const file of others) assert.doesNotMatch(read(file), /heic-web-parts"/, file);
  });

  it("is one exact version, looked at before it was taken in", () => {
    const { dependencies } = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    assert.match(dependencies["libheif-js"] ?? "", /^\d+\.\d+\.\d+$/);
  });
});

describe("a photograph that is chosen and not posted", () => {
  // Whatever is in the store of photographs still to be sent goes by itself at the next opening of the app, so it would be published.
  it("is out of reach of the device's store and of the network", () => {
    for (const file of ["view-models/early-copies.ts", "view-models/use-early-copies.ts"]) {
      const imports = read(file).match(/from "[^"]+"/g)?.join("\n") ?? "";
      assert.doesNotMatch(imports, /store|unsent|upload-copies|send-|use-upload-submit|supabase|diagnostics/, file);
      assert.doesNotMatch(read(file), /\bfetch\(|XMLHttpRequest|indexedDB|console\./, file);
    }
  });
});

describe("retry boundary", () => {
  it("sends only photographs that are not added, and remembers the added ones between attempts", () => {
    const hook = readUploadHook(root);
    assert.match(hook, /pendingItems\(items, rows\)/);
    assert.match(hook, /runUploadAttempt\(\{\s*items: snapshot,\s*rows,/);
    assert.match(hook, /keepFinishedRows\(/);
    assert.match(hook, /onSaved: \(id, accepted\) => \{\s*saved\.current\.set\(id, accepted\);\s*copies\.forget\(id\);\s*listsChanged\(\);/);
    assert.match(hook, /settleAttempt\(\{/);
    assert.match(hook, /addSelection\(itemsRef\.current, incoming, floor\)/);
    assert.match(hook, /stampFloor\.current = nextStamp\(/);
    assert.match(hook, /finishedUpload\(\[\.\.\.saved\.current\.values\(\)\]/);
    const submit = hook.slice(hook.indexOf("async function send("), hook.indexOf("function clearAll"));
    assert.ok(submit.length > 0);
    assert.doesNotMatch(submit, /setRows\(\[\]\)|runUploadQueue|saved\.current\.clear/);
  });

  it("tells the member what failed and what a retry does, and lets a member skip a failed photograph", () => {
    const hook = readUploadHook(root);
    assert.match(hook, /retryNotice\(\{/);
    assert.match(hook, /nothingLeftToSend\(/);
    assert.match(hook, /submitLabel\(\{/);
  });

  it("keeps the button wording in the view-model and the form presentational", () => {
    const form = read("components/upload-form.tsx");
    assert.match(form, /\{upload\.submitLabel\}/);
    assert.doesNotMatch(form, /copy\.upload\.(busy|submit|retry)/);
  });

  it("has the database count every photograph before one is stored, for all servers and tabs at once", () => {
    const steps = read("lib/upload-photo.ts");
    assert.ok(steps.indexOf('rpc("claim_upload"') > 0);
    assert.ok(steps.indexOf('rpc("claim_upload"') < steps.indexOf("storePhotoCopies(world"));
    assert.doesNotMatch(readUploadHook(root) + steps + read("app/api/v1/uploads/route.ts"), /turnstileToken|verifyTurnstile/);
  });

  it("lets only the server's own check of the token start a member's count again", () => {
    const callers = ["app", "components", "lib", "view-models"].flatMap(sources).filter((file) => read(file).includes("upload_check_passed"));
    assert.deepEqual(callers, ["app/api/v1/uploads/check/route.ts"]);
    assert.match(read(callers[0]!), /verifyTurnstile\(\{\s*token,\s*action: "upload",/);
  });

  it("draws the check for a photograph in one place, in the upload sheet", () => {
    const screens = ["app", "components"].flatMap(sources);
    assert.deepEqual(screens.filter((file) => /action="upload"/.test(read(file))), ["components/upload-check.tsx"]);
    assert.deepEqual(screens.filter((file) => /<UploadCheck\b/.test(read(file))), ["components/upload-form.tsx"]);
  });
});

describe("duplicate-upload boundary", () => {
  it("looks a key up only among the member's own photographs, through their own signed-in client", () => {
    const lookup = read("lib/upload-replay.ts");
    assert.match(lookup, /\.eq\("uploader_id", userId\)/);
    assert.match(lookup, /\.eq\("upload_key", key\)/);
    assert.doesNotMatch(lookup, /createServiceClient|SERVICE_ROLE/);
    assert.match(read("lib/upload-photo.ts"), /findSavedUpload\(auth\.client, auth\.userId,/);
  });

  it("makes the phone send one key per photograph, keeps it across retries, and drops it with the photograph", () => {
    const hook = readUploadHook(root);
    assert.match(hook, /job: jobs\.of\(id\)/);
    assert.match(hook, /jobs\.forget\(id\)/);
    assert.match(hook, /jobs\.clear\(\)/);
    // The copies on the device go by the same key, so one sent twice from there is still saved once.
    assert.match(hook, /\{ uploadKey, details, post \} = jobs\.of\(id\);\s*return \{ id: uploadKey,/);
    const submit = hook.slice(hook.indexOf("async function send("), hook.indexOf("function clearAll"));
    assert.doesNotMatch(submit, /jobs\.clear/);
    assert.match(hook, /upload: \(file, photo, id\) => recovery\.send\(id, \(\) => \{/);
  });

  it("enforces the rule in the database, and the shape of the key lives in one place", () => {
    const migration = read("../../supabase/migrations/20261217120000_upload_idempotency.sql");
    assert.match(migration, /create unique index if not exists photos_uploader_upload_key_key\s+on photos \(uploader_id, upload_key\)\s+where upload_key is not null/);
    assert.match(read("lib/upload-replay.ts"), /uploadKeySchema/);
    assert.doesNotMatch(read("lib/upload-replay.ts"), /\[0-9a-f\]\{8\}/i);
    assert.match(apiErrors.badUploadKey, /Reload the page/);
  });
});

describe("what the upload route may say", () => {
  it("hands out no storage link of its own", () => {
    assert.doesNotMatch(read("app/api/v1/uploads/route.ts") + read("lib/upload-photo.ts"), /signedGetUrl|signed/i);
  });
});
