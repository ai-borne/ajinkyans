import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REMOVED_FOR_GOOD_DAYS, REMOVED_PHOTO_DAYS, photoObjectKeys } from "@ajinkyans/core";
import { fakeBucket } from "./photo-vault-fixtures.ts";
import { VAULT, fillVault, vaultFaults, vaultSet, type VaultRound } from "./photo-vault.ts";

const DAY = 86_400_000;
const HOUR = DAY / 24;
const MONDAY = Date.UTC(2026, 11, 28);
const photo = (n: number) => Object.values(photoObjectKeys(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`));

function world({ page, copies }: { page?: number; copies?: number } = {}) {
  const live = fakeBucket({ page });
  const vault = fakeBucket({ page, lockMs: VAULT.lockDays * DAY });
  const round = (now = MONDAY + 6 * HOUR, clock = () => now) => {
    vault.clock.now = now;
    return fillVault({ photos: live.bucket, vault: vault.bucket, now, clock, copies });
  };
  return { live, vault, round };
}

describe("the week a copy belongs to", () => {
  it("starts on Monday, by the world's clock, and lasts seven days", () => {
    assert.equal(vaultSet(MONDAY), "sets/2026-12-28/");
    assert.equal(vaultSet(MONDAY + 7 * DAY - 1), "sets/2026-12-28/");
    assert.equal(vaultSet(MONDAY - 1), "sets/2026-12-21/");
    assert.equal(vaultSet(MONDAY + 7 * DAY), "sets/2027-01-04/");
  });
});

describe("copying the photographs to the vault", () => {
  it("copies every file as it is, under the week's folder, and a second round has nothing to do", async () => {
    const { live, vault, round } = world({ page: 2 });
    for (const key of [...photo(1), ...photo(2)]) live.add(key);
    assert.deepEqual(await round(), { copied: 6, failed: 0, error: undefined, unfinished: false, inSet: 0, gone: 0, age: 6 * HOUR });
    for (const key of photo(1)) assert.deepEqual(vault.files.get(`sets/2026-12-28/${key}`)?.words, key);
    assert.equal(vault.files.get(`sets/2026-12-28/${photo(1)[0]}`)?.type, "image/jpeg");
    const again = await round();
    assert.deepEqual([again.copied, again.inSet], [0, 6]);
  });

  it("finds a new photograph wherever its name falls among the others", async () => {
    const { live, vault, round } = world({ page: 3 });
    for (const n of [1, 5, 9]) for (const key of photo(n)) live.add(key);
    await round();
    for (const n of [0, 3, 7, 12]) for (const key of photo(n)) live.add(key);
    assert.equal((await round()).copied, 12);
    assert.equal(vault.files.size, live.files.size);
  });

  it("starts a new full set each week, so a locked copy is never needed for longer than its lock", async () => {
    const { live, vault, round } = world();
    for (const key of photo(1)) live.add(key);
    await round();
    assert.equal((await round(MONDAY + 7 * DAY)).copied, 3);
    assert.equal(vault.files.size, 6);
  });

  it("copies nothing but photographs", async () => {
    const { live, vault, round } = world();
    live.add("something-else/file.jpg");
    await round();
    assert.equal(vault.files.size, 0);
  });

  it("does so many in a round and goes on in the next, so any number of photographs gets done", async () => {
    const { live, vault, round } = world({ page: 4, copies: 5 });
    for (const n of [1, 2, 3, 4]) for (const key of photo(n)) live.add(key);
    assert.deepEqual([(await round()).unfinished, vault.files.size], [true, 5]);
    await round();
    assert.deepEqual([(await round()).unfinished, vault.files.size], [false, 12]);
  });

  it("stops in time when storage is slow, and says that some are left", async () => {
    const { live, vault, round } = world();
    for (let n = 0; n < 20; n += 1) for (const key of photo(n)) live.add(key);
    const start = MONDAY + 6 * HOUR;
    let asked = 0;
    const outcome = await round(start, () => start + (asked += 1) * (VAULT.roundMs / 10));
    assert.equal(outcome.unfinished, true);
    assert.ok(vault.files.size > 0 && vault.files.size < 20);
  });
});

describe("what goes wrong", () => {
  it("one file that cannot be copied stops no other, and the next round tries it again", async () => {
    const { live, vault, round } = world();
    for (const key of [...photo(1), ...photo(2)]) live.add(key);
    live.world.failing.add(photo(1)[0]!);
    const outcome = await round();
    assert.deepEqual([outcome.copied, outcome.failed, vault.files.size], [5, 1, 5]);
    assert.ok(outcome.error instanceof Error);
    live.world.failing.clear();
    assert.equal((await round()).copied, 1);
  });

  it("a copy that is not the same as its photograph counts as failed", async () => {
    const { live, vault, round } = world();
    for (const key of photo(1)) live.add(key);
    vault.world.spoiled.add(`sets/2026-12-28/${photo(1)[1]}`);
    assert.deepEqual([(await round()).failed, vault.files.size], [1, 3]);
  });

  it("a photograph that is deleted while the round runs is no fault", async () => {
    const { live, round } = world();
    for (const key of photo(1)) live.add(key);
    const get = live.bucket.get;
    live.bucket.get = async (key) => (key === photo(1)[2] ? null : get(key));
    assert.deepEqual([(await round()).copied, (await round()).failed], [2, 0]);
  });
});

describe("what a thief or a mistake can do", () => {
  it("emptying the live bucket leaves every copy, and the rounds after it do not touch them", async () => {
    const { live, vault, round } = world();
    for (let n = 0; n < 12; n += 1) for (const key of photo(n)) live.add(key);
    await round();
    live.files.clear();
    const outcome = await round();
    assert.deepEqual([vault.files.size, outcome.gone, outcome.inSet], [36, 36, 36]);
    assert.deepEqual(vaultFaults(outcome).map(({ step }) => step), ["gone"]);
  });

  it("a locked copy can be neither deleted nor replaced", async () => {
    const { live, vault, round } = world();
    for (const key of photo(1)) live.add(key);
    await round();
    const copy = `sets/2026-12-28/${photo(1)[0]}`;
    await assert.rejects(vault.bucket.delete(copy));
    await assert.rejects(vault.bucket.put(copy, new Blob(["x"]).stream(), {}));
  });
});

describe("what is worth a report", () => {
  const well: VaultRound = { copied: 3, failed: 0, error: undefined, unfinished: false, inSet: 900, gone: 0, age: 2 * DAY };
  const steps = (change: Partial<VaultRound>) => vaultFaults({ ...well, ...change }).map(({ area, step }) => `${area}:${step}`);

  it("nothing, when all is well or a big new set is still being made on its first day", () => {
    assert.deepEqual(steps({}), []);
    assert.deepEqual(steps({ unfinished: true, age: DAY - 1 }), []);
  });

  it("a file that was not copied, and a set that is not whole after a day", () => {
    assert.deepEqual(steps({ failed: 1, error: new Error("storage") }), ["vault:copy"]);
    assert.deepEqual(steps({ unfinished: true, age: DAY + 1 }), ["vault:behind"]);
  });

  it("many photographs gone at once, but not what a few members remove in a week", () => {
    assert.deepEqual(steps({ gone: 89 }), []);
    assert.deepEqual(steps({ gone: 90 }), ["vault:gone"]);
    assert.deepEqual(steps({ inSet: 60, gone: VAULT.goneFiles - 1 }), []);
    assert.deepEqual(steps({ inSet: 60, gone: VAULT.goneFiles }), ["vault:gone"]);
  });
});

describe("the promise on the privacy page", () => {
  it("holds: a copy is locked for no longer than it is kept, and two sets always overlap", () => {
    assert.ok(VAULT.keptDays >= VAULT.lockDays);
    assert.ok(VAULT.lockDays >= 3 * 7);
  });

  it("holds for a removed photograph: its week, a day for the daily job, its last copy, and a day for Cloudflare to clear it", () => {
    assert.ok(REMOVED_PHOTO_DAYS + 1 + VAULT.keptDays + 1 < REMOVED_FOR_GOOD_DAYS);
  });
});
