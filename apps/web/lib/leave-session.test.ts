import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leaveSession } from "./leave-session.ts";

describe("leaving once a session has ended", () => {
  it("wipes the device first and then opens the home page afresh, with nothing unsaved holding this one, so nothing stays on the screen or in memory", async () => {
    const done: string[] = [];
    await leaveSession({ clear: async () => void done.push("clear"), letGo: () => void done.push("let go"), open: (path) => void done.push(`open ${path}`) });
    assert.deepEqual(done, ["clear", "let go", "open /"]);
  });

  it("leaves all the same when the device cannot be wiped: the home page wipes again", async () => {
    const opened: string[] = [];
    await leaveSession({ clear: () => Promise.reject(new Error("storage")), letGo: () => undefined, open: (path) => void opened.push(path) });
    assert.deepEqual(opened, ["/"]);
  });
});
