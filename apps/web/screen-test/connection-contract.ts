import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DeviceConnection } from "@/lib/connection";

// What every version of the device's connection (lib/connection.ts) owes the app. The browser's passes it now, and so does the made-up
// one the tests use. An app's own, on the phone's network service, runs the very same tests.

/** One made-up device, on a good line. */
export type ConnectionWorld = {
  start: () => DeviceConnection;
  goOffline: () => void;
  comeBack: () => void;
  /** How many are being told, so that nobody who has left is kept. */
  watching: () => number;
};

export function connectionContract(version: string, makeWorld: () => ConnectionWorld): void {
  describe(`the device's connection: ${version}`, () => {
    it("says whether the device is offline as it is now, not as it was at the start", () => {
      const world = makeWorld();
      const connection = world.start();
      assert.equal(connection.now().offline, false);
      world.goOffline();
      assert.equal(connection.now().offline, true);
      world.comeBack();
      assert.equal(connection.now().offline, false);
    });

    it("tells whoever watches when the line goes and when it comes back, and already says so itself by then", () => {
      const world = makeWorld();
      const connection = world.start();
      const told: boolean[] = [];
      connection.watch(() => told.push(connection.now().offline));
      world.goOffline();
      world.comeBack();
      assert.deepEqual(told, [true, false]);
    });

    it("stops telling the one who leaves, however often they say so, and nobody else", () => {
      const world = makeWorld();
      const connection = world.start();
      const told: string[] = [];
      const leave = connection.watch(() => told.push("first"));
      connection.watch(() => told.push("second"));
      leave();
      leave();
      world.goOffline();
      assert.deepEqual(told, ["second"]);
      assert.equal(world.watching(), 1);
    });
  });
}
