import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { YEAR_MIN, yearMax } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { toPhotoFilters } from "./archive-filters.ts";
import { archiveBatchYear, archivePresentation, filterChips, sheetFilterCount } from "./archive-presentation.ts";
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
      { photoCount: 0, passoutYear: 1978, batchYear: null, filtersActive: false },
      now,
    );
    assert.equal(presentation.mode, "invite");
    assert.equal(presentation.showFilters, false);
    assert.equal(presentation.showShare, false);
    assert.equal(presentation.invite, INVITE);
    assert.equal(presentation.invite, copy.archive.invite);
    assert.equal(presentation.addLabel, "Add a photograph");
    assert.equal(presentation.addLabel, copy.profile.addPhotograph);
    assert.equal(presentation.uploadHref, "/me?add=1&batch=1978");
    assert.equal(presentation.uploadHref.includes("school"), false);
    assert.equal(presentation.empty, null);
    assert.equal("initialBatch" in presentation, false);
    assert.equal("moreOpen" in presentation, false);
  });

  it("keeps the filter empty sentence when a filter matched nothing", () => {
    const presentation = archivePresentation(
      { photoCount: 0, passoutYear: 1978, batchYear: null, filtersActive: true },
      now,
    );
    assert.equal(presentation.mode, "filtered-empty");
    assert.equal(presentation.showFilters, true);
    assert.equal(presentation.showShare, true);
    assert.equal(presentation.empty, FILTER_EMPTY);
    assert.equal(presentation.empty, copy.archive.empty);
    assert.equal(presentation.invite, null);
    assert.equal(presentation.addLabel, null);
  });

  it("invites the first photograph of an empty batch, for that batch and not for the member's own", () => {
    const presentation = archivePresentation({ photoCount: 0, passoutYear: 1998, batchYear: 1978, filtersActive: false }, now);
    assert.equal(presentation.mode, "invite");
    assert.equal(presentation.invite, "No photographs from 1978 yet. Yours could be the first.");
    assert.equal(presentation.invite, copy.archive.batchInvite(1978));
    assert.equal(presentation.addLabel, copy.profile.addPhotograph);
    assert.equal(presentation.uploadHref, "/me?add=1&batch=1978");
    assert.equal(presentation.showFilters, false);
  });

  it("offers to clear a filter that matched nothing, in a batch too, rather than inviting", () => {
    for (const batchYear of [null, 1978]) {
      const presentation = archivePresentation({ photoCount: 0, passoutYear: 1978, batchYear, filtersActive: true }, now);
      assert.equal(presentation.mode, "filtered-empty");
      assert.equal(presentation.clearLabel, copy.archive.clearFilters);
      assert.equal(presentation.invite, null);
    }
    assert.equal(archivePresentation({ photoCount: 3, passoutYear: 1978, batchYear: null, filtersActive: true }, now).clearLabel, null);
  });

  it("offers an upload for the viewer's pass-out year when the archive has photographs", () => {
    const presentation = archivePresentation(
      { photoCount: 3, passoutYear: 1978, batchYear: null, filtersActive: true },
      now,
    );
    assert.equal(presentation.mode, "browse");
    assert.equal(presentation.showFilters, true);
    assert.equal(presentation.showShare, true);
    assert.equal(presentation.uploadHref, `/me?add=1&batch=${uploadBatchPrefill("1978", now)}`);
    assert.equal(presentation.empty, null);
    assert.equal(presentation.invite, null);
  });

  it("ignores a pass-out year outside the batch bounds", () => {
    assert.equal(archiveBatchYear(1978, now), uploadBatchPrefill("1978", now));
    assert.equal(archiveBatchYear(null, now), null);
    assert.equal(archiveBatchYear(YEAR_MIN - 1, now), null);
    assert.equal(archiveBatchYear(yearMax(now) + 1, now), null);
    const presentation = archivePresentation(
      { photoCount: 4, passoutYear: 1800, batchYear: null, filtersActive: false },
      now,
    );
    assert.equal(presentation.mode, "browse");
    assert.equal(presentation.uploadHref, "/me?add=1");
  });

  it("counts the Filter sheet's own choices, and not the batch a page is fixed to", () => {
    const clear = { batch: "", decade: "", house: "", occasion: "", schoolNumber: "" };
    assert.equal(sheetFilterCount(clear), 0);
    assert.equal(sheetFilterCount({ ...clear, batch: "1978" }), 0);
    assert.equal(sheetFilterCount({ ...clear, decade: "1970", house: "karve" }), 2);
    assert.equal(sheetFilterCount({ batch: "1978", decade: "1970", house: "karve", occasion: "reunion", schoolNumber: "1204" }), 4);
  });

  it("names each filter that is on in the sheet's own words, one to take off at a time", () => {
    assert.deepEqual(filterChips({ batch: "1978", decade: "1970", house: "karve", occasion: "reunion", schoolNumber: "1204" }), [
      { field: "decade", label: copy.archive.decadeName(1970) },
      { field: "house", label: "Karve" },
      { field: "occasion", label: "Reunion" },
      { field: "schoolNumber", label: copy.archive.schoolNumberName("1204") },
    ]);
  });

  it("does not call a school number that is only half typed a filter: the list is not filtered by it yet", () => {
    const half = { batch: "", decade: "", house: "", occasion: "", schoolNumber: "12a" };
    assert.equal(toPhotoFilters({ ...half, cursor: null }).schoolNumber, null);
    assert.deepEqual(filterChips(half), []);
    assert.equal(sheetFilterCount(half), 0);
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
    assert.match(hook, /sheetFilterCount\(/);
    assert.match(hook, /usePosts\(needCensus \? ask : null, /);
    assert.match(hook, /copy\.archive\.loadFailed/);
    assert.doesNotMatch(hook, /schoolNumberSchema/);
    assert.doesNotMatch(hook, /error\.message/);
    assert.doesNotMatch(hook, /YEAR_MIN/);
    // The page the member is on, and the look at the unfiltered list. No others: when the member comes back, one question about every
    // photograph the list has loaded (view-models/use-when-gone.ts) takes the place of reading pages again.
    assert.match(hook, /usePosts\(ask, toPhotoFilters\(\{ \.\.\.fields, cursor \}\), inHand\)/);
    assert.equal((hook.match(/usePosts\(/g) ?? []).length, 2);
    assert.match(hook, /useWhenGone\(\{\s+list: listOf\(/);

    assert.match(page, /enterPath\(viewer\)/);
    // Page and layout draw the one screen, so what a member may do on it is worked out in one place.
    const screen = readFileSync(join(root, "components/archive-screen.tsx"), "utf8");
    assert.match(page, /<ArchiveScreen profile=\{viewer\.profile\} batchYear=\{null\} \/>/);
    assert.match(batch, /<ArchiveScreen profile=\{viewer\.profile\} batchYear=\{yearNumber\} \/>/);
    assert.match(screen, /passoutYear=\{profile\.passout_year\}/);
    assert.match(screen, /role=\{profile\.role\}\s+memberId=\{profile\.id\}\s+canRemove=\{canDeletePhoto\(profile\.role\)\}/);
    assert.doesNotMatch(page + batch + browser, /canRotate/);
    assert.doesNotMatch(page, /FamilyLink/);
    assert.doesNotMatch(page, /usePosts|from\("photos"\)/);
    assert.doesNotMatch(browser, /usePosts|from\("photos"\)|photoCount|filtersActive/);
    assert.match(browser, /presentation\.mode === "invite"/);
    assert.match(browser, /presentation\.showFilters/);
    assert.match(browser, /presentation\.showShare/);
    assert.match(browser, /presentation\.uploadHref/);
    // The floating Add button is the member layout's, one for every tab.
    assert.doesNotMatch(browser, /UploadFab/);
    assert.match(browser, /presentation\.empty/);
    assert.match(browser, /presentation\.clearLabel/);
    assert.doesNotMatch(browser, /admin/);

    assert.match(batch, /batchGateCopy\(/);
    assert.match(batch, /uploadBatchPrefill\(/);
    assert.match(batch, /gate\.mode === "open" \? gate\.story : gate\.sentence\(yearNumber\)/);
    assert.doesNotMatch(batch, /visible to vouched alumni/);
    assert.doesNotMatch(batch, /YEAR_MIN/);
    assert.equal(batch.includes(OPEN_STORY), false);
  });

  it("keeps the tiles free of words, puts the details in the viewer's sheet, and keeps room for a finger on every viewer control", () => {
    const gallery = readFileSync(join(root, "components/photograph-gallery.tsx"), "utf8");
    const tile = readFileSync(join(root, "components/archive-tile.tsx"), "utf8");
    const lightbox = readFileSync(join(root, "components/archive-lightbox.tsx"), "utf8");
    const filterSheet = readFileSync(join(root, "components/archive-filter-sheet.tsx"), "utf8");

    assert.doesNotMatch(gallery, /captionsOnTile|linesFor|ArchiveYearGroup|heading/);
    assert.doesNotMatch(tile, /ArchiveCaption|lines/);
    assert.doesNotMatch(lightbox, /ArchiveCaption|lines/);
    assert.match(lightbox, /<PhotoDetailsSheet/);
    // Close, previous, next, the two zoom buttons, the menu and its items are all the shared Button, which has room for a finger.
    const [controls, menu] = ["viewer-controls", "viewer-menu"].map((name) => readFileSync(join(root, `components/${name}.tsx`), "utf8")) as [string, string];
    assert.equal((controls.match(/variant="viewer"/g) ?? []).length, 5);
    assert.equal((menu.match(/variant="viewer"/g) ?? []).length, 2);
    assert.doesNotMatch(controls + menu, /<button/);
    assert.match(readFileSync(join(root, "components/ui/button.tsx"), "utf8"), /\btouch-target\b/);
    for (const words of ["previous", "next", "zoomIn", "zoomOut", "close"]) assert.match(controls, new RegExp(`copy\\.archive\\.${words}`));
    // Details is in the menu and nowhere else in the viewer.
    assert.match(lightbox, /label: copy\.photo\.details/);
    assert.doesNotMatch(controls, /copy\.photo\.details/);

    assert.match(filterSheet, /<Sheet/);
    assert.match(filterSheet, /<ArchiveFilters/);
    // The viewer's action row (Like and Share) and its double tap are handed in by the screen, so the family view,
    // which hands in neither, has no row and no likes.
    assert.match(controls, /\{actionRow\}/);
    assert.doesNotMatch(lightbox, /\{share\}/);
    const shared = readFileSync(join(root, "components/shared-gallery.tsx"), "utf8");
    assert.doesNotMatch(shared, /shareFor|actionRowFor|onLike|PhotoActions|ShareButton|LikeButton|useLikes/);
    assert.doesNotMatch(readFileSync(join(root, "view-models/use-shared.ts"), "utf8"), /useLikes|photo_like/);
  });
});
