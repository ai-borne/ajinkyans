import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PHOTO_LAYOUT, PHOTO_LAYOUTS } from "@/lib/photo-layout";
import type { PhotoLayoutStore } from "@/lib/photo-layout-store";

// What every place that keeps the Grid or Single choice (lib/photo-layout-store.ts) owes the app. The website's cookie passes it now, read
// by the page and by the server alike. An app's own settings run the very same tests: they only have to say how to make a phone.

/** One made-up device. */
export type LayoutWorld = {
  /** The store as the app has it after starting on this device. Asked for twice, it is the same device started again. */
  start: () => PhotoLayoutStore;
  /** Puts something in the choice's place that the app would never write. */
  spoil: (text: string) => void;
};

export function photoLayoutContract(version: string, makeWorld: () => LayoutWorld): void {
  describe(`where the photograph layout is kept: ${version}`, () => {
    it("is the grid on a device where nobody has chosen", async () => {
      assert.equal(await makeWorld().start().read(), DEFAULT_PHOTO_LAYOUT);
    });

    it("gives back the last choice, at once and after the app is started again", async () => {
      const world = makeWorld();
      const store = world.start();
      for (const layout of [...PHOTO_LAYOUTS, ...[...PHOTO_LAYOUTS].reverse()]) {
        await store.write(layout);
        assert.equal(await store.read(), layout);
        assert.equal(await world.start().read(), layout);
      }
    });

    it("has written by the time the call returns, so a page that is left at once has kept the choice", async () => {
      const world = makeWorld();
      void world.start().write("single");
      assert.equal(await world.start().read(), "single");
    });

    it("is the grid when what is kept there is not one of its two words", async () => {
      for (const text of ["", "list", "Single", "single,grid", "__proto__", "<script>"]) {
        const world = makeWorld();
        world.spoil(text);
        assert.equal(await world.start().read(), DEFAULT_PHOTO_LAYOUT, text);
      }
    });
  });
}
