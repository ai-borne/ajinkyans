import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { labelFor, OCCASIONS, PHOTO_HOUSES, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { cardDetails, photoDetailRows, photoPageRows, type PhotoDetailsInput } from "./photo-details.ts";

const labels = copy.photo.detailLabels;

function input(over: Partial<PhotoDetailsInput> = {}): PhotoDetailsInput {
  return {
    captureOn: "1998-06-21",
    captureYear: 1998,
    batchYear: 2001,
    house: "karve",
    occasion: "sports",
    note: "Annual sports day",
    taggedNames: ["Vikram", "Asha"],
    uploaderName: "Meera",
    held: false,
    ...over,
  };
}

function card(over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id: "7d3f5a52-0c2e-4f6e-9a55-000000000001",
    uploader_id: "u1",
    uploader_username: "Meera",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: ["Vikram", "Asha"],
    ...over,
  };
}

describe("photoDetailRows", () => {
  it("lists date, batch, house, occasion with its note, tagged names and uploader, in that order", () => {
    const rows = photoDetailRows(input());
    assert.deepEqual(
      rows.map((row) => row.label),
      [labels.taken, labels.batch, labels.house, labels.occasion, labels.tagged, labels.uploadedBy],
    );
    assert.deepEqual(
      rows.map((row) => row.value),
      [
        "21 Jun 1998",
        "2001",
        labelFor(PHOTO_HOUSES, "karve"),
        copy.photo.occasionWithNote(labelFor(OCCASIONS, "sports"), "Annual sports day"),
        "Asha, Vikram",
        "Meera",
      ],
    );
  });

  it("never shows the raw ISO date", () => {
    for (const row of photoDetailRows(input())) assert.doesNotMatch(row.value, /\d{4}-\d{2}-\d{2}/);
  });

  it("drops the rows it has nothing for, but always says when and who", () => {
    const rows = photoDetailRows(
      input({ captureOn: null, captureYear: null, batchYear: null, house: null, occasion: null, note: null, taggedNames: [] }),
    );
    assert.deepEqual(rows, [
      { key: "taken", label: labels.taken, value: copy.dates.undated },
      { key: "uploadedBy", label: labels.uploadedBy, value: "Meera" },
    ]);
  });

  it("shows a note on its own when there is no occasion, and drops a blank note", () => {
    const noteOnly = photoDetailRows(input({ occasion: null, note: "  Reunion  " })).find((row) => row.key === "occasion");
    assert.equal(noteOnly?.value, "Reunion");
    const blank = photoDetailRows(input({ note: "   " })).find((row) => row.key === "occasion");
    assert.equal(blank?.value, labelFor(OCCASIONS, "sports"));
  });

  it("puts the held notice first, only while the photograph is held", () => {
    const rows = photoDetailRows(input({ held: true }));
    assert.deepEqual(rows[0], { key: "held", label: labels.review, value: copy.archive.waitingForReview });
    for (const held of [false, null, undefined]) {
      assert.equal(photoDetailRows(input({ held })).some((row) => row.key === "held"), false, String(held));
    }
  });

  it("sorts the tagged names, drops blank ones, and does not change the list it was given", () => {
    const names = ["Zubin", " ", "asha", "Bharat"];
    const tagged = photoDetailRows(input({ taggedNames: names })).find((row) => row.key === "tagged");
    assert.equal(tagged?.value, "Bharat, Zubin, asha");
    assert.deepEqual(names, ["Zubin", " ", "asha", "Bharat"]);
  });

  it("uses the anonymous wording when the uploader's name is missing", () => {
    for (const uploaderName of [null, "", "  "]) {
      const row = photoDetailRows(input({ uploaderName })).at(-1);
      assert.deepEqual(row, { key: "uploadedBy", label: labels.uploadedBy, value: copy.photo.anonymous });
    }
  });

  it("gives the year alone when only the year is known", () => {
    assert.equal(photoDetailRows(input({ captureOn: null, captureYear: 1975 }))[0]?.value, "1975");
  });
});

describe("cardDetails", () => {
  it("reads a photograph card into the details, with names only and never a school number", () => {
    const details = cardDetails(card({ held: true, occasion_note: "Finals" }));
    assert.deepEqual(details, {
      captureOn: "1998-06-21",
      captureYear: 1998,
      batchYear: 2001,
      house: "karve",
      occasion: "sports",
      note: "Finals",
      taggedNames: ["Vikram", "Asha"],
      uploaderName: "Meera",
      held: true,
    });
    const shown = photoDetailRows(details).map((row) => row.value).join(" ");
    assert.doesNotMatch(shown, /1001/);
  });

  it("copes with a card that has no tag list", () => {
    const details = cardDetails({ ...card(), tagged_usernames: undefined as unknown as string[] });
    assert.deepEqual(details.taggedNames, []);
  });
});

describe("photoPageRows", () => {
  const card = {
    id: "7d3f5a52-0c2e-4f6e-9a55-000000000001",
    uploader_id: "u1",
    uploader_username: "Meera",
    uploader_school_number: "4321",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve" as const,
    occasion: "sports" as const,
    occasion_note: null,
    created_at: "2026-12-18T10:00:00+00:00",
    tagged_usernames: ["Vikram", "Asha"],
    held: true,
  };

  it("lists the card's own details, with the uploader and the tagged names that came on it, and no short held row", () => {
    const rows = photoPageRows(card);
    assert.deepEqual(rows.map((row) => row.key), ["taken", "batch", "house", "occasion", "tagged", "uploadedBy"]);
    assert.equal(rows.find((row) => row.key === "tagged")?.value, "Asha, Vikram");
    assert.equal(rows.find((row) => row.key === "uploadedBy")?.value, "Meera");
    assert.doesNotMatch(JSON.stringify(rows), /4321/);
  });
});
