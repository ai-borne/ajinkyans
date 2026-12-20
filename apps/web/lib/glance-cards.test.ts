import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PhotoCard } from "@ajinkyans/core";
import { familyCards, sharedCards } from "./glance-cards.ts";

function card(over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id: "7d3f5a52-0c2e-4f6e-9a55-000000000001",
    uploader_id: "11111111-1111-4111-8111-111111111111",
    uploader_username: "Meera",
    uploader_school_number: "4321",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: ["Vikram"],
    updated_at: "2026-12-18T10:00:00Z",
    width: 4000,
    height: 3000,
    ...over,
  };
}

describe("the family link's photograph cards", () => {
  it("carry names only: no school number and no member id leave the server", () => {
    const [shared] = familyCards([card()]);
    assert.equal(shared?.uploader_school_number, "");
    assert.equal(shared?.uploader_id, "");
    assert.doesNotMatch(JSON.stringify(shared), /4321|11111111-1111/);
  });

  it("keep everything the grid, the viewer and the next page need", () => {
    const [shared] = familyCards([card()]);
    const { uploader_school_number: _number, uploader_id: _id, ...rest } = card();
    const { uploader_school_number: _n, uploader_id: _i, ...kept } = shared!;
    assert.deepEqual(kept, rest);
  });

  it("are what the family link's list route sends", () => {
    const route = readFileSync(join(import.meta.dirname, "../app/api/v1/glance/photos/route.ts"), "utf8");
    assert.match(route, /familyCards\(await withPhotoVersions\(service, data \?\? \[\]\)\)/);
  });
});

describe("a batch family link's photograph cards (Phase 11)", () => {
  it("carry no member's details at all: no name, no tag, no school number and no member id leave the server", () => {
    const [shared] = sharedCards([card()]);
    assert.equal(shared?.uploader_username, "");
    assert.deepEqual(shared?.tagged_usernames, []);
    assert.equal(shared?.uploader_school_number, "");
    assert.equal(shared?.uploader_id, "");
    assert.doesNotMatch(JSON.stringify(shared), /Meera|Vikram|4321|11111111-1111/);
  });

  it("keep the photograph's own facts: when, which batch, house, occasion, its version and shape, and paging", () => {
    const [shared] = sharedCards([card()]);
    const { uploader_school_number: _n, uploader_id: _i, uploader_username: _u, tagged_usernames: _t, ...photo } = card();
    const { uploader_school_number: _a, uploader_id: _b, uploader_username: _c, tagged_usernames: _d, ...kept } = shared!;
    assert.deepEqual(kept, photo);
  });

  it("are what the shared list route sends", () => {
    const route = readFileSync(join(import.meta.dirname, "../app/api/v1/shared/photos/route.ts"), "utf8");
    assert.match(route, /sharedCards\(await withPhotoVersions\(service, /);
  });
});
