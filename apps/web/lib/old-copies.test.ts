import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeDevice } from "../screen-test/fake-device.ts";
import { OLD_COPIES_PATH, clearOldCopies } from "./old-copies.ts";

// Before December 2026 the browser's own cache was told to keep each photograph for a year. A page cannot look into that cache
// or empty it, but an answer from the server can ask the browser to. It must be
// an ordinary answer, not a redirect (e2e/member-device-photos.spec.ts runs it in both engines).

function phone({ visitedBefore = true, answers = [true] }: { visitedBefore?: boolean; answers?: (boolean | "offline")[] } = {}) {
  const { settings } = fakeDevice();
  const asked: string[] = [];
  const ask = async (path: string) => {
    asked.push(path);
    const answer = answers[asked.length - 1] ?? true;
    if (answer === "offline") throw new TypeError("offline");
    return { ok: answer };
  };
  return { asked, open: () => clearOldCopies({ settings, visitedBefore, ask }) };
}

describe("copies an older version of the app left in the browser's cache", () => {
  it("are cleared once on each device, and never again", async () => {
    const { asked, open } = phone();
    for (let visit = 0; visit < 3; visit += 1) await open();
    assert.deepEqual(asked, [OLD_COPIES_PATH]);
  });

  it("are tried again on the next visit when the browser could not be asked", async () => {
    const { asked, open } = phone({ answers: ["offline", false, true] });
    for (let visit = 0; visit < 5; visit += 1) await open();
    assert.equal(asked.length, 3);
  });

  it("cannot be there on a device that has never opened the app, so a first visit is not slowed", async () => {
    const { asked, open } = phone({ visitedBefore: false });
    await open();
    assert.deepEqual(asked, []);
  });

  it("are left where the browser gives no storage to note it in, so it is not done on every page", async () => {
    let asked = 0;
    await clearOldCopies({ settings: null, visitedBefore: true, ask: async () => ({ ok: Boolean((asked += 1)) }) });
    assert.equal(asked, 0);
  });
});
