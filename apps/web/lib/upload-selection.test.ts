import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { megabytes } from "./megabytes.ts";
import {
  addSelection,
  applyProgressRow,
  attachRowStatus,
  canSubmit,
  finishedCount,
  progressIndex,
  progressRowId,
  removeSelection,
  uploadProgress,
  type ProgressRow,
} from "./upload-selection.ts";

function named(name: string, lastModified = 5) {
  return new File([Uint8Array.from([1, 2, 3])], name, { type: "image/jpeg", lastModified });
}

describe("upload selection", () => {
  it("adds photographs and removes one without dropping the rest", () => {
    const a = named("a.jpg");
    const b = named("b.jpg");
    const first = addSelection([], [a, b]);
    assert.deepEqual(
      first.map((item) => item.file.name),
      ["a.jpg", "b.jpg"],
    );
    assert.equal(first[0].file, a);
    assert.equal(first[1].file, b);
    assert.notEqual(first[0].id, first[1].id);

    const added = addSelection(first, [named("c.jpg")]);
    assert.deepEqual(
      added.map((item) => item.file.name),
      ["a.jpg", "b.jpg", "c.jpg"],
    );
    assert.equal(addSelection(first, []).length, 2);

    const removed = removeSelection(added, added[1].id);
    assert.deepEqual(
      removed.map((item) => item.file.name),
      ["a.jpg", "c.jpg"],
    );
    assert.equal(removeSelection(removed, "missing").length, 2);
  });

  it("keeps a new id when the same name is chosen again after a remove", () => {
    const first = addSelection([], [named("a.jpg"), named("b.jpg", 6)]);
    const without = removeSelection(first, first[0].id);
    const next = addSelection(without, [named("a.jpg")]);
    assert.deepEqual(
      next.map((item) => item.file.name),
      ["b.jpg", "a.jpg"],
    );
    assert.equal(new Set(next.map((item) => item.id)).size, 2);
    assert.equal(
      next.some((item) => item.id === first[0].id),
      false,
    );
  });

  it("enables submit for a picture and a ready check, with or without tags", () => {
    assert.equal(canSubmit({ fileCount: 1, turnstileReady: true, busy: false, tags: "" }), true);
    assert.equal(canSubmit({ fileCount: 2, turnstileReady: true, busy: false }), true);
    assert.equal(canSubmit({ fileCount: 1, turnstileReady: true, busy: false, tags: "1204, 1188" }), true);
    assert.equal(canSubmit({ fileCount: 0, turnstileReady: true, busy: false, tags: "" }), false);
    assert.equal(canSubmit({ fileCount: 2, turnstileReady: false, busy: false, tags: "" }), false);
    assert.equal(canSubmit({ fileCount: 2, turnstileReady: true, busy: true, tags: "" }), false);
  });
});

describe("upload progress", () => {
  it("returns the count sentence and keeps the other rows when one file fails", () => {
    assert.equal(uploadProgress({ done: 2, total: 5 }), "2 of 5.");
    assert.equal(uploadProgress({ done: 2, total: 5 }), copy.upload.progress(2, 5));

    const rows: ProgressRow[] = [
      { id: "a", status: "done", error: null },
      { id: "b", status: "uploading", error: null },
      { id: "c", status: "uploading", error: null },
    ];
    const next = applyProgressRow(rows, { id: "b", status: "error", error: copy.upload.rowFailed });
    assert.equal(next.length, 3);
    assert.equal(next[0].status, "done");
    assert.equal(next[0].error, null);
    assert.equal(next[1].status, "error");
    assert.equal(next[1].error, copy.upload.rowFailed);
    assert.equal(next[2].status, "uploading");
    assert.equal(finishedCount(next), 2);
    assert.equal(uploadProgress({ done: finishedCount(next), total: 5 }), "2 of 5.");

    const items = addSelection([], [named("a.jpg"), named("b.jpg", 8)]);
    const marked = attachRowStatus(items, [{ id: items[1].id, status: "error", error: copy.upload.rowFailed }]);
    assert.equal(marked[0].status, "idle");
    assert.equal(marked[0].error, null);
    assert.equal(marked[1].status, "error");
    assert.equal(marked[1].error, copy.upload.rowFailed);
    assert.equal(marked[0].file.name, "a.jpg");
    assert.equal(progressRowId(1, "b.jpg"), "1:b.jpg");
    assert.equal(progressIndex("1:b.jpg"), 1);
    assert.equal(progressIndex("nope"), -1);
  });
});

describe("upload screen boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps the phone upload decisions in the selection module and the existing upload contract", () => {
    assert.equal(copy.upload.added, "Photograph added");
    assert.equal(copy.upload.title, "Add photographs from this phone");
    assert.equal(copy.upload.pick, "Choose photographs");
    assert.equal(copy.upload.shared, "These details apply to every chosen photograph.");
    assert.equal(copy.upload.details, "Add a house or occasion");
    assert.equal(copy.upload.people, "Tag people, if you remember their numbers");
    assert.equal(copy.upload.remove, "Remove");
    assert.equal(copy.upload.removeNamed("a.jpg"), "Remove a.jpg");
    assert.equal(copy.upload.tagPlaceholder, "1204, 1188");
    assert.equal(copy.upload.progress(2, 5), "2 of 5.");

    const hook = readFileSync(join(root, "view-models/use-upload.ts"), "utf8");
    const form = readFileSync(join(root, "components/upload-form.tsx"), "utf8");
    const picker = readFileSync(join(root, "components/upload-picker.tsx"), "utf8");
    const details = readFileSync(join(root, "components/upload-details.tsx"), "utf8");
    const page = readFileSync(join(root, "app/upload/page.tsx"), "utf8");
    const route = readFileSync(join(root, "app/api/v1/uploads/route.ts"), "utf8");
    const gate = readFileSync(join(root, "lib/upload-gate.ts"), "utf8");
    const outcome = readFileSync(join(root, "lib/upload-outcome.ts"), "utf8");
    const schema = readFileSync(join(root, "../../packages/core/src/schemas.ts"), "utf8");

    assert.match(hook, /from "@\/lib\/upload-selection"/);
    assert.match(hook, /addSelection\(/);
    assert.match(hook, /removeSelection\(/);
    assert.match(hook, /applyProgressRow\(/);
    assert.match(hook, /uploadProgress\(/);
    assert.match(hook, /canSubmit\(\{\s*fileCount: items\.length,\s*turnstileReady,\s*busy,\s*\}\)/);
    assert.match(hook, /runUploadQueue\(/);
    assert.match(hook, /createTokenQueue\(/);
    assert.match(hook, /getSession\(/);
    assert.match(hook, /form\.set\("turnstileToken", token\)/);
    assert.match(hook, /form\.set\("file", body, file\.name\)/);
    assert.match(hook, /form\.set\("batchYear", shared\.batchYear\)/);
    assert.match(hook, /form\.set\("house", shared\.house\)/);
    assert.match(hook, /form\.set\("occasion", shared\.occasion\)/);
    assert.match(hook, /form\.set\("occasionNote", shared\.occasionNote\)/);
    assert.match(hook, /form\.set\("schoolNumbers", shared\.schoolNumbers\)/);
    assert.match(hook, /acceptedUploadDecision\(/);
    assert.match(hook, /uploadOutcome\(/);
    assert.match(hook, /outcome\.path/);
    assert.doesNotMatch(hook, /uploadSavedCopy/);
    assert.doesNotMatch(hook, /router\.push\(`\/photo\//);
    assert.doesNotMatch(hook, /addedHeld|in the archive/);
    assert.doesNotMatch(hook, /form\.set\("moderation"/);
    assert.doesNotMatch(hook, /console\./);
    assert.doesNotMatch(hook, /file\.type/);

    assert.match(page, /\{copy\.upload\.title\}/);
    assert.match(page, /uploadBatchPrefill\(/);
    assert.match(page, /batchYear=\{batchYear\}/);

    assert.ok(form.indexOf("<UploadPicker") < form.indexOf("<UploadDetails"));
    assert.ok(form.indexOf("<UploadDetails") < form.indexOf("<TurnstileField"));
    assert.match(form, /action="upload"/);
    assert.match(form, /execution="execute"/);
    assert.match(form, /disabled=\{!upload\.submitEnabled\}/);
    assert.match(form, /upload\.progress/);

    assert.match(picker, /type="file"/);
    assert.match(picker, /multiple/);
    assert.match(picker, /accept="image\/jpeg,image\/png,image\/webp,image\/heic,image\/heif"/);
    assert.match(picker, /copy\.upload\.pick/);
    assert.match(picker, /copy\.upload\.remove/);
    assert.match(picker, /onRemove\(item\.id\)/);
    assert.match(picker, /item\.status === "error"/);
    assert.match(picker, /copy\.upload\.rowFailed/);
    assert.match(picker, /aria-label=\{copy\.upload\.removeNamed\(item\.name\)\}/);
    assert.match(picker, /hidden sm:grid[\s\S]*copy\.upload\.drop/);
    assert.ok(picker.indexOf("copy.upload.pick") < picker.indexOf("copy.upload.remove"));
    assert.ok(picker.indexOf("copy.upload.remove") < picker.indexOf("copy.upload.drop"));
    assert.doesNotMatch(picker, /name="batchYear"|schoolNumbers|occasionNote|file\.type/);

    assert.match(details, /copy\.upload\.shared/);
    assert.match(details, /name="batchYear"/);
    assert.match(details, /key=\{batchYear \?\? "empty"\}/);
    assert.match(details, /defaultValue=\{batchYear \?\? ""\}/);
    assert.match(details, /copy\.upload\.details/);
    assert.match(details, /copy\.upload\.house/);
    assert.match(details, /copy\.upload\.occasion/);
    assert.match(details, /copy\.upload\.note/);
    assert.match(details, /copy\.upload\.people/);
    assert.match(details, /name="schoolNumbers"/);
    assert.match(details, /placeholder=\{copy\.upload\.tagPlaceholder\}/);
    assert.equal((details.match(/<details/g) ?? []).length, 2);
    assert.doesNotMatch(details, /<details[^>]*\sopen/);
    assert.doesNotMatch(details, /type="file"/);
    const batchAt = details.indexOf("copy.upload.batch");
    const detailsAt = details.indexOf("copy.upload.details");
    const houseAt = details.indexOf("copy.upload.house");
    const peopleAt = details.indexOf("copy.upload.people");
    const tagsAt = details.indexOf("copy.upload.tagPlaceholder");
    assert.ok(batchAt !== -1 && batchAt < detailsAt);
    assert.ok(detailsAt < houseAt);
    assert.ok(houseAt < details.indexOf("copy.upload.occasion"));
    assert.ok(details.indexOf("copy.upload.occasion") < details.indexOf("copy.upload.note"));
    assert.ok(details.indexOf("copy.upload.note") < peopleAt);
    assert.ok(peopleAt < tagsAt);

    assert.match(route, /verifyTurnstile\(/);
    assert.match(route, /assessUpload\(/);
    assert.match(route, /await moderateStoredPhoto\(/);
    assert.match(route, /return json\(\{ id, moderation \}\)/);
    assert.doesNotMatch(route, /waitUntil/);
    assert.doesNotMatch(route, /form\.get\("moderation"\)/);
    assert.doesNotMatch(route, /console\./);
    assert.match(gate, /createUploadFieldsSchema\(/);
    assert.match(schema, /batchYear: yearField\(now\)\.nullable\(\)/);
    assert.match(outcome, /export function uploadOutcome/);
    assert.match(outcome, /copy\.upload\.addedArchive/);
    assert.match(outcome, /copy\.upload\.addedManyArchive/);
    assert.match(outcome, /copy\.upload\.addedHeld/);
    assert.match(outcome, /copy\.upload\.addedManyHeld/);
    assert.doesNotMatch(outcome, /0\.5|0\.7/);
  });
});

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
