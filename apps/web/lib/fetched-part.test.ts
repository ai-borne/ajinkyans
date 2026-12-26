import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeClock } from "../screen-test/fake-line.ts";
import { PART_RETRY_MS, untilArrived } from "./fetched-part.ts";

describe("a part of the app that is fetched when it is first needed", () => {
  it("is not asked for again when what went wrong was not its arrival", async () => {
    const clock = fakeClock();
    let asked = 0;
    const broken = new Error("broken photograph");
    const get = async () => {
      asked += 1;
      throw broken;
    };
    await assert.rejects(untilArrived(get, { ready: async () => undefined, timers: clock.timers, didNotArrive: () => false }), broken);
    assert.equal(asked, 1);
  });

  it("is asked for again after each wait, and then no more", async () => {
    const clock = fakeClock();
    let asked = 0;
    const get = async () => {
      asked += 1;
      throw new Error("not there");
    };
    const failed = assert.rejects(untilArrived(get, { ready: async () => undefined, timers: clock.timers }), /not there/);
    for (const ms of PART_RETRY_MS) await clock.pass(ms);
    await failed;
    assert.equal(asked, PART_RETRY_MS.length + 1);
  });
});
