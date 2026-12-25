import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { privacyNoteSeen, sawPrivacyNote } from "./privacy-note.ts";

function madeUpStorage() {
  const kept = new Map<string, string>();
  return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
}
const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("how photographs are kept, told in full before the first upload", () => {
  it("is still to be told on a device that has sent nothing, and is told once", () => {
    const storage = madeUpStorage();
    assert.equal(privacyNoteSeen(storage), false);
    sawPrivacyNote(storage);
    assert.equal(privacyNoteSeen(storage), true);
  });

  it("keeps nothing about the member, only that it was told", () => {
    const storage = madeUpStorage();
    sawPrivacyNote(storage);
    assert.deepEqual([...storage.kept.values()], ["1"]);
  });

  // Better told twice than never.
  it("is told in full where the browser keeps nothing", () => {
    assert.doesNotThrow(() => sawPrivacyNote(blocked));
    for (const storage of [blocked, null]) assert.equal(privacyNoteSeen(storage), false);
  });
});
