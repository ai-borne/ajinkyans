import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STRAYS, runStrayTidy, straysErased, tidyStrays, type StrayWorld } from "./stray-files.ts";
import { VAULT } from "./photo-vault.ts";
import { photoFileKeys, photoObjectKeys } from "./r2.ts";

const NOW = Date.UTC(2027, 0, 10);
const DAY = 86_400_000;
const id = (n: number, first = "5") => `${first}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Kept = { key: string; uploaded: Date };
const photo = (which: string, days: number): Kept[] => Object.values(photoObjectKeys(which)).map((key) => ({ key, uploaded: new Date(NOW - days * DAY) }));

/** Storage as Cloudflare answers for it: in the order of the names, a page at a time. */
function world(files: Kept[], recorded: string[], changes: Partial<StrayWorld> = {}, pageSize = 7) {
  const kept = [...files].sort((one, other) => (one.key < other.key ? -1 : 1));
  const removed: string[] = [];
  const asked: string[][] = [];
  const pages: string[] = [];
  const made: StrayWorld = {
    list: async (after) => {
      pages.push(after);
      const rest = kept.filter(({ key }) => key > after);
      return { objects: rest.slice(0, pageSize), truncated: rest.length > pageSize };
    },
    withoutRecord: async (ids) => (asked.push(ids), ids.filter((one) => !recorded.includes(one))),
    removeFiles: async (keys) => void removed.push(...keys),
    erase: true,
    start: id(0, "0"),
    now: NOW,
    ...changes,
  };
  return { made, removed, asked, pages };
}

describe("files that belong to no photograph", () => {
  const files = [...photo(id(1), 9), ...photo(id(2), 9), ...photo(id(3), 9)];

  it("are erased, every file such a photograph may have, and never one with a record", async () => {
    const day = world(files, [id(1), id(3)]);
    assert.deepEqual(await tidyStrays(day.made), { photographs: 3, strays: [id(2)], erased: 1 });
    assert.deepEqual(day.removed, photoFileKeys(id(2)));
  });

  it("are only counted and listed until erasing is switched on", async () => {
    const day = world(files, [id(1)], { erase: false });
    assert.deepEqual(await tidyStrays(day.made), { photographs: 3, strays: [id(2), id(3)], erased: 0 });
    assert.deepEqual(day.removed, []);
    for (const value of [undefined, "", "off", "ON", "true"]) assert.equal(straysErased({ ERASE_STRAY_FILES: value }), false, value);
    assert.equal(straysErased({ ERASE_STRAY_FILES: "on" }), true);
  });

  it("are left alone for a day, since a photograph is stored a moment before it is recorded", async () => {
    const young = [...photo(id(4), 0.9), ...photo(id(5), 1.1)];
    const day = world(young, []);
    assert.deepEqual((await tidyStrays(day.made)).strays, [id(5)]);
    const mixed = [...photo(id(6), 9).slice(0, 2), ...photo(id(6), 0.5).slice(2)];
    assert.deepEqual((await tidyStrays(world(mixed, []).made)).strays, []);
  });

  it("are only those with a name the app gives: anything else in storage is not touched and not asked about", async () => {
    const odd = ["photos/notes.txt", `photos/${id(7)}/other.txt`, `photos/${id(7)}/x/thumb.jpg`, "photos/not-an-id/thumb.webp"].map((key) => ({ key, uploaded: new Date(0) }));
    const day = world(odd, []);
    assert.deepEqual(await tidyStrays(day.made), { photographs: 0, strays: [], erased: 0 });
    assert.deepEqual([day.asked, day.removed], [[], []]);
  });
});

describe("one night's work", () => {
  const many = (count: number) => Array.from({ length: count }, (_, n) => id(n + 1));

  it("erases a few at most, and the rest on the nights after", async () => {
    const ids = many(STRAYS.perRun + 2);
    const day = world(ids.flatMap((one) => photo(one, 9)), []);
    const { strays, erased } = await tidyStrays(day.made);
    assert.deepEqual([strays.length, erased], [STRAYS.perRun + 2, STRAYS.perRun]);
    assert.equal(day.removed.length, photoFileKeys(id(1)).length * STRAYS.perRun);
  });

  it("erases nothing at all when so many have no record that the records are more likely to be missing", async () => {
    const day = world(many(STRAYS.tooMany).flatMap((one) => photo(one, 9)), [], {}, 1000);
    const { strays, erased } = await tidyStrays(day.made);
    assert.deepEqual([strays.length, erased, day.removed], [STRAYS.tooMany, 0, []]);
  });

  it("stays below what the watch over the copies takes for a disaster", () => {
    assert.ok(STRAYS.perRun * Object.keys(photoObjectKeys(id(1))).length < VAULT.goneFiles);
  });

  it("looks at a limited part of storage, from a place that changes, and goes round the end to where it began", async () => {
    const ids = ["1", "4", "9", "e"].map((first) => id(1, first));
    const day = world(ids.flatMap((one) => photo(one, 9)), [], { start: id(0, "8"), erase: false });
    const { photographs, strays } = await tidyStrays(day.made);
    assert.deepEqual([photographs, strays], [4, [ids[2], ids[3], ids[0], ids[1]]]);
    const long = world(many(400).flatMap((one) => photo(one, 9)), many(400), {}, 3);
    assert.equal((await tidyStrays(long.made)).photographs, STRAYS.pages);
    assert.equal(long.pages.length, STRAYS.pages);
  });

  it("erases nothing when the database does not answer, or names one it was not asked about", async () => {
    const files = photo(id(1), 9);
    const down = world(files, [], { withoutRecord: async () => Promise.reject(new Error("down")) });
    await assert.rejects(tidyStrays(down.made));
    assert.deepEqual(down.removed, []);
    const odd = world(files, [], { withoutRecord: async () => [id(9)] });
    assert.deepEqual([(await tidyStrays(odd.made)).strays, odd.removed], [[], []]);
  });
});

describe("the daily job", () => {
  it("writes down how many there were and which, with or without erasing", async () => {
    const lines: string[] = [];
    await runStrayTidy(world(photo(id(1), 9), [], { erase: false }).made, async () => assert.fail("nothing went wrong"), (line) => lines.push(line));
    assert.deepEqual(lines.map((line) => JSON.parse(line) as unknown), [{ strayFiles: { photographs: 1, strays: [id(1)], erased: 0 } }]);
  });

  it("reports a night that failed, and one with too many, and never throws", async () => {
    const told: unknown[] = [];
    const report = async (what: unknown) => void told.push(what);
    const fault = Object.assign(new Error("refused"), { code: "42501" });
    await runStrayTidy(world(photo(id(1), 9), [], { withoutRecord: async () => Promise.reject(fault) }).made, report, () => undefined);
    const ids = Array.from({ length: STRAYS.tooMany }, (_, n) => id(n + 1));
    await runStrayTidy(world(ids.flatMap((one) => photo(one, 9)), [], {}, 1000).made, report, () => undefined);
    assert.deepEqual(told, [{ area: "erasure", step: "list", error: fault, code: "42501" }, { area: "erasure", step: "behind", count: STRAYS.tooMany }]);
  });
});
