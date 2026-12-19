import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { YEAR_MIN, yearMax } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { archiveBatchYear, archiveFiltersActive, archivePresentation } from "./archive-presentation.ts";
import { batchGateCopy } from "./batch-gate.ts";
import { uploadBatchPrefill } from "./upload-batch.ts";

const now = new Date("2026-12-10T00:00:00Z");
const INVITE = "There are no photographs yet, and the ones on your phone are how it starts.";
const FILTER_EMPTY = "No photographs in this filter yet.";
const OPEN_STORY = "Sign in, add your school number, then add photographs.";
const CLOSED = "Photographs from Batch 1978 are visible to vouched alumni.";

describe("archive presentation", () => {
  it("invites an upload when nothing is in the archive and no filter is active", () => {
    const presentation = archivePresentation(
      { photoCount: 0, passoutYear: 1978, filtersActive: false, moreOpen: true },
      now,
    );
    assert.equal(presentation.mode, "invite");
    assert.equal(presentation.showFilters, false);
    assert.equal(presentation.showFamilyLink, false);
    assert.equal(presentation.moreOpen, false);
    assert.equal(presentation.invite, INVITE);
    assert.equal(presentation.invite, copy.archive.invite);
    assert.equal(presentation.addLabel, "Add a photograph");
    assert.equal(presentation.addLabel, copy.profile.addPhotograph);
    assert.equal(presentation.uploadHref, "/me?add=1&batch=1978");
    assert.equal(presentation.uploadHref.includes("school"), false);
    assert.equal(presentation.empty, null);
    assert.equal(presentation.initialBatch, 1978);
  });

  it("keeps the filter empty sentence when a filter matched nothing", () => {
    const presentation = archivePresentation(
      { photoCount: 0, passoutYear: 1978, filtersActive: true, moreOpen: false },
      now,
    );
    assert.equal(presentation.mode, "filtered-empty");
    assert.equal(presentation.showFilters, true);
    assert.equal(presentation.showFamilyLink, true);
    assert.equal(presentation.moreOpen, false);
    assert.equal(presentation.empty, FILTER_EMPTY);
    assert.equal(presentation.empty, copy.archive.empty);
    assert.equal(presentation.invite, null);
    assert.equal(presentation.addLabel, null);
  });

  it("opens more filters only after they are asked for", () => {
    const asked = archivePresentation(
      { photoCount: 0, passoutYear: 1978, filtersActive: true, moreOpen: true },
      now,
    );
    assert.equal(asked.mode, "filtered-empty");
    assert.equal(asked.showFilters, true);
    assert.equal(asked.moreOpen, true);
  });

  it("starts a filled archive on the viewer's pass-out year with more filters closed", () => {
    const presentation = archivePresentation(
      { photoCount: 3, passoutYear: 1978, filtersActive: true, moreOpen: false },
      now,
    );
    assert.equal(presentation.mode, "browse");
    assert.equal(presentation.showFilters, true);
    assert.equal(presentation.showFamilyLink, true);
    assert.equal(presentation.moreOpen, false);
    assert.equal(presentation.initialBatch, 1978);
    assert.equal(presentation.initialBatch, uploadBatchPrefill("1978", now));
    assert.equal(presentation.empty, null);
    assert.equal(presentation.invite, null);
  });

  it("ignores a pass-out year outside the batch bounds", () => {
    assert.equal(archiveBatchYear(1978, now), uploadBatchPrefill("1978", now));
    assert.equal(archiveBatchYear(null, now), null);
    assert.equal(archiveBatchYear(YEAR_MIN - 1, now), null);
    assert.equal(archiveBatchYear(yearMax(now) + 1, now), null);
    const presentation = archivePresentation(
      { photoCount: 4, passoutYear: 1800, filtersActive: false, moreOpen: false },
      now,
    );
    assert.equal(presentation.mode, "browse");
    assert.equal(presentation.initialBatch, null);
    assert.equal(presentation.uploadHref, "/me?add=1");
    assert.equal(presentation.moreOpen, false);
  });

  it("treats a batch, decade, house, occasion, or school number as an active filter", () => {
    const clear = { batch: "", decade: "", house: "", occasion: "", schoolNumber: "" };
    assert.equal(archiveFiltersActive(clear), false);
    assert.equal(archiveFiltersActive({ ...clear, batch: "1978" }), true);
    assert.equal(archiveFiltersActive({ ...clear, decade: "1970" }), true);
    assert.equal(archiveFiltersActive({ ...clear, house: "karve" }), true);
    assert.equal(archiveFiltersActive({ ...clear, occasion: "reunion" }), true);
    assert.equal(archiveFiltersActive({ ...clear, schoolNumber: "12ab" }), true);
  });
});

describe("batch gate copy", () => {
  it("uses the open story when vouching is off and the closed sentence when vouching is on", () => {
    const open = batchGateCopy(false);
    assert.equal(open.mode, "open");
    if (open.mode !== "open") return;
    assert.equal(open.story, OPEN_STORY);
    assert.equal(open.story, copy.batch.open);
    assert.equal(open.story.includes("vouched"), false);
    assert.equal(open.signIn, copy.batch.signIn);

    const closed = batchGateCopy(true);
    assert.equal(closed.mode, "closed");
    if (closed.mode !== "closed") return;
    assert.equal(closed.sentence(1978), CLOSED);
    assert.equal(closed.sentence(1978), copy.batch.closed(1978));
    assert.equal(closed.signIn, copy.batch.signIn);
  });
});

describe("archive boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps filter parsing on toPhotoFilters and the screens on the presentation", () => {
    const presentation = readFileSync(join(root, "lib/archive-presentation.ts"), "utf8");
    const hook = readFileSync(join(root, "view-models/use-archive.ts"), "utf8");
    const browser = readFileSync(join(root, "components/archive-browser.tsx"), "utf8");
    const page = readFileSync(join(root, "app/(member)/archive/page.tsx"), "utf8");
    const batch = readFileSync(join(root, "app/(member)/batch/[year]/page.tsx"), "utf8");
    const filters = readFileSync(join(root, "lib/archive-filters.ts"), "utf8");

    assert.match(presentation, /uploadBatchPrefill\(/);
    assert.match(presentation, /uploadEntryHref\(/);
    assert.doesNotMatch(presentation, /"\/upload/);
    assert.doesNotMatch(presentation, /YEAR_MIN/);
    assert.match(filters, /schoolNumberSchema/);
    assert.match(hook, /toPhotoFilters\(/);
    assert.match(hook, /archivePresentation\(/);
    assert.match(hook, /archiveFiltersActive\(/);
    assert.match(hook, /archiveBatchYear\(/);
    assert.match(hook, /archiveEmpty \? false : archiveFiltersActive\(/);
    assert.match(hook, /usePhotos\(client, censusFilters\)/);
    assert.match(hook, /copy\.archive\.loadFailed/);
    assert.doesNotMatch(hook, /schoolNumberSchema/);
    assert.doesNotMatch(hook, /error\.message/);
    assert.doesNotMatch(hook, /YEAR_MIN/);
    assert.equal((hook.match(/usePhotos\(/g) ?? []).length, 2);

    assert.match(page, /archiveEntry\(/);
    assert.match(page, /passoutYear=\{viewer\.profile\.passout_year\}/);
    assert.match(page, /canRotate=\{viewer\.profile\.role === "admin"\}/);
    assert.doesNotMatch(page, /FamilyLink/);
    assert.doesNotMatch(page, /usePhotos|from\("photos"\)/);
    assert.doesNotMatch(browser, /usePhotos|from\("photos"\)|photoCount|filtersActive/);
    assert.match(browser, /presentation\.mode === "invite"/);
    assert.match(browser, /presentation\.showFilters/);
    assert.match(browser, /presentation\.showFamilyLink/);
    assert.match(browser, /presentation\.uploadHref/);
    assert.match(browser, /<UploadFab batchYear=\{archive\.batchYear\}/);
    assert.match(browser, /presentation\.empty/);
    assert.doesNotMatch(browser, /admin/);

    assert.match(batch, /batchGateCopy\(/);
    assert.match(batch, /uploadBatchPrefill\(/);
    assert.match(batch, /gate\.mode === "open" \? gate\.story : gate\.sentence\(yearNumber\)/);
    assert.doesNotMatch(batch, /visible to vouched alumni/);
    assert.doesNotMatch(batch, /YEAR_MIN/);
    assert.equal(batch.includes(OPEN_STORY), false);
  });

  it("moves captions onto the opened photograph and keeps a 44px target on previous, next, and close", () => {
    const gallery = readFileSync(join(root, "components/photograph-gallery.tsx"), "utf8");
    const glance = readFileSync(join(root, "components/glance-gallery.tsx"), "utf8");
    const browser = readFileSync(join(root, "components/archive-browser.tsx"), "utf8");
    const lightbox = readFileSync(join(root, "components/archive-lightbox.tsx"), "utf8");
    const filterBar = readFileSync(join(root, "components/archive-filters.tsx"), "utf8");
    const family = readFileSync(join(root, "components/family-link.tsx"), "utf8");

    assert.match(gallery, /captionsOnTile \? linesFor\(tile\.photo\) : undefined/);
    assert.doesNotMatch(browser, /captionsOnTile/);
    assert.match(glance, /captionsOnTile/);
    assert.match(lightbox, /<ArchiveCaption/);
    // Close, previous, next, and the link to the photograph's page are all the shared Button, which is 44px tall.
    assert.equal((lightbox.match(/variant="viewer"/g) ?? []).length, 4);
    assert.match(readFileSync(join(root, "components/ui/button.tsx"), "utf8"), /min-h-11/);
    assert.match(lightbox, /copy\.archive\.previous/);
    assert.match(lightbox, /copy\.archive\.next/);
    assert.match(lightbox, /copy\.archive\.close/);

    const moreAt = filterBar.indexOf("moreOpen ?");
    assert.ok(moreAt > filterBar.indexOf("copy.archive.yourBatch"));
    assert.ok(moreAt > filterBar.indexOf("copy.archive.allYears"));
    assert.ok(filterBar.indexOf("copy.archive.house") > moreAt);
    assert.ok(filterBar.indexOf("copy.archive.occasion") > moreAt);
    assert.ok(filterBar.indexOf("copy.archive.schoolNumber") > moreAt);
    assert.match(family, /canRotate \?/);
    assert.match(family, /copy\.glance\.rotate/);
  });
});
