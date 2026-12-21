import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { LANDING_IMAGES, LANDING_LICENCES, type LandingImage } from "../content/landing-photos.ts";
import { quarterFile, withExifOrientation } from "./image-fixtures.ts";
import { landingImageProblems, LANDING_FOLDER, metadataProblems } from "./landing-photos.ts";
import { appSourceFiles } from "./source-files.ts";

// Plan Phase 13, with Phase 0's choice (docs/landing-photos/choices.md): the landing page shows the original fort
// illustration, inlined so its colours are the theme's role tokens. It is own work, so it needs no credit. Any
// photograph added later must be in public/landing/, have an entry here, carry a reuse licence and no metadata.
const root = join(import.meta.dirname, "..");
const folder = join(root, "public", LANDING_FOLDER);
const folderFiles = existsSync(folder) ? readdirSync(folder) : [];

const photo: LandingImage = {
  kind: "photo",
  file: "fort.jpg",
  licence: "CC BY-SA",
  author: "A. Photographer",
  source: "https://commons.wikimedia.org/wiki/File:Fort.jpg",
  licenceLink: "https://creativecommons.org/licenses/by-sa/4.0/",
  credit: "A. Photographer, CC BY-SA 4.0, via Wikimedia Commons",
  alt: "The fort wall at dawn",
};

describe("the landing images list", () => {
  it("is valid against what is really in public/landing/", () => {
    assert.deepEqual(landingImageProblems(LANDING_IMAGES, folderFiles), []);
  });

  it("holds Phase 0's choice: the fort illustration, own work, and no photograph", () => {
    assert.deepEqual(LANDING_IMAGES, [{ kind: "illustration", file: "components/landing-illustration.tsx", licence: "own" }]);
    assert.deepEqual(folderFiles, []);
  });

  it("allows only own work, CC0, Public Domain, CC BY and CC BY-SA", () => {
    assert.deepEqual([...LANDING_LICENCES], ["own", "CC0", "Public Domain", "CC BY", "CC BY-SA"]);
  });

  it("points at an illustration that exists, and only the landing page draws it", () => {
    for (const image of LANDING_IMAGES) assert.ok(existsSync(join(root, image.file)), image.file);
    const users = appSourceFiles(root).filter((path) => readFileSync(path, "utf8").includes("@/components/landing-illustration"));
    assert.deepEqual(users.map((path) => relative(root, path)), ["app/(public)/page.tsx"]);
  });
});

describe("the licence rules", () => {
  const problems = (images: readonly LandingImage[], files: readonly string[] = ["fort.jpg"]) => landingImageProblems(images, files);

  it("accept a properly credited Commons photograph that is in the folder", () => {
    assert.deepEqual(problems([photo]), []);
  });

  it("refuse a licence that is not on the list (NC, ND, all rights reserved)", () => {
    for (const licence of ["CC BY-NC", "CC BY-ND", "All rights reserved", ""]) {
      assert.notDeepEqual(problems([{ ...photo, licence } as LandingImage]), [], licence);
    }
  });

  it("refuse a photograph by someone else without an author, a Commons page, a licence link or a credit line", () => {
    for (const change of [{ author: " " }, { source: "https://example.com/fort.jpg" }, { source: "http://commons.wikimedia.org/wiki/File:Fort.jpg" }, { licenceLink: "" }, { credit: "" }, { alt: "" }]) {
      assert.notDeepEqual(problems([{ ...photo, ...change }]), [], JSON.stringify(change));
    }
  });

  it("let Sunil's own photograph go without a credit, but not without alt text", () => {
    const own: LandingImage = { kind: "photo", file: "fort.jpg", licence: "own", author: "", source: "", licenceLink: "", credit: "", alt: "Parade ground" };
    assert.deepEqual(problems([own]), []);
    assert.notDeepEqual(problems([{ ...own, alt: "" }]), []);
  });

  it("refuse an illustration that is not own work", () => {
    assert.notDeepEqual(problems([{ kind: "illustration", file: "components/x.tsx", licence: "CC BY" } as unknown as LandingImage], []), []);
  });

  it("match the folder one to one: a file with no entry, an entry with no file, and two entries for one file all fail", () => {
    assert.notDeepEqual(problems([], ["fort.jpg"]), []);
    assert.notDeepEqual(problems([photo], []), []);
    assert.notDeepEqual(problems([photo, photo]), []);
  });
});

describe("the metadata rule", () => {
  it("passes a picture with no EXIF, GPS or XMP block", async () => {
    assert.deepEqual(await metadataProblems("clean.jpg", quarterFile(16, 16, "jpeg")), []);
  });

  it("fails a picture that still carries an EXIF block", async () => {
    assert.notDeepEqual(await metadataProblems("tagged.jpg", withExifOrientation(quarterFile(16, 16, "jpeg"), 6)), []);
  });

  it("finds nothing to strip in the folder today", async () => {
    for (const name of folderFiles) assert.deepEqual(await metadataProblems(name, readFileSync(join(folder, name))), []);
  });
});
