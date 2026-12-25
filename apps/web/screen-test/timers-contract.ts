import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Timers } from "@/lib/timers";

// What every version of the device's timers (lib/timers.ts) owes the app. The browser's passes it now, and so do the made-up ones the
// tests use. An app's own run the very same tests.

export type TimersWorld = { start: () => Timers; pass: (ms: number) => void | Promise<void> };

export function timersContract(version: string, makeWorld: () => TimersWorld): void {
  describe(`the device's timers: ${version}`, () => {
    it("run once, when their time has come and not before", async () => {
      const world = makeWorld();
      let ran = 0;
      world.start().after(1000, () => (ran += 1));
      await world.pass(999);
      assert.equal(ran, 0);
      await world.pass(1);
      assert.equal(ran, 1);
      await world.pass(5000);
      assert.equal(ran, 1);
    });

    it("never run once they are called off, which may be said twice, or too late", async () => {
      const world = makeWorld();
      const timers = world.start();
      const ran: string[] = [];
      const callOff = timers.after(1000, () => ran.push("called off"));
      const late = timers.after(1000, () => ran.push("kept"));
      callOff();
      callOff();
      await world.pass(1000);
      late();
      assert.deepEqual(ran, ["kept"]);
    });

    it("run in the order of their times, not in the order they were asked for", async () => {
      const world = makeWorld();
      const timers = world.start();
      const ran: string[] = [];
      timers.after(60_000, () => ran.push("last"));
      timers.after(2000, () => ran.push("first"));
      await world.pass(60_000);
      assert.deepEqual(ran, ["first", "last"]);
    });
  });
}
