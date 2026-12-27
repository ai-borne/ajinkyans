import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ERASE_ROUNDS, erasePhotos, runErasure } from "./photo-erasure.ts";
import { PHOTOS_PER_ROUND, photoFileKeys } from "./r2.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function world(due: number) {
  const left = Array.from({ length: due }, (_, n) => id(n));
  const did: string[] = [];
  const removed: string[] = [];
  return {
    left, did, removed,
    due: async (limit: number) => (did.push("due"), left.slice(0, limit)),
    removeFiles: async (keys: string[]) => void (did.push("files"), removed.push(...keys)),
    note: async (ids: string[]) => void (did.push("note"), left.splice(0, ids.length)),
  };
}

describe("erasing the files of removed photographs", () => {
  it("removes every file each one may have, and only then notes that they are gone", async () => {
    const day = world(2);
    assert.equal(await erasePhotos(day), 2);
    assert.deepEqual(day.removed, [id(0), id(1)].flatMap(photoFileKeys));
    assert.deepEqual(day.did, ["due", "files", "note"]);
  });

  it("asks storage for nothing when none is due", async () => {
    const day = world(0);
    assert.equal(await erasePhotos(day), 0);
    assert.deepEqual(day.did, ["due"]);
  });

  it("works in rounds, and leaves the rest of a very long list for tomorrow", async () => {
    const some = world(PHOTOS_PER_ROUND + 1);
    assert.equal(await erasePhotos(some), PHOTOS_PER_ROUND + 1);
    const many = world(PHOTOS_PER_ROUND * (ERASE_ROUNDS + 1));
    assert.equal(await erasePhotos(many), PHOTOS_PER_ROUND * ERASE_ROUNDS);
  });

  it("notes nothing when storage fails, so the same ones are due tomorrow", async () => {
    const day = world(3);
    day.removeFiles = async () => Promise.reject(new Error("storage"));
    await assert.rejects(erasePhotos(day));
    assert.equal(day.left.length, 3);
  });
});

describe("the daily job", () => {
  it("reports a day that failed, once, and never throws", async () => {
    const day = world(3);
    const fault = Object.assign(new Error("refused"), { code: "42501" });
    day.removeFiles = async () => Promise.reject(fault);
    const told: unknown[] = [];
    await runErasure(day, async (report) => void told.push(report));
    assert.deepEqual(told, [{ area: "erasure", step: "erase", error: fault, code: "42501" }]);
  });

  it("says nothing of a day that went well", async () => {
    await runErasure(world(3), async () => assert.fail("nothing went wrong"));
  });
});
