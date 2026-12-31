import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DevicePhoto } from "@ajinkyans/core";
import type { DevicePhotos } from "@/lib/device-photos";
import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";

// What every version of the store of photographs on a device (lib/device-photos.ts) owes the app, whichever phone or browser it is
// for. The website's version passes it now, with the real service worker. An Android or iPhone version runs the very same tests:
// it only has to say how to make a phone.

/** One made-up phone, and the server its photographs come from. */
export type DeviceWorld = {
  /** The store as the app has it after starting on this phone. Asked for twice, it is the same phone started again. */
  start: () => DevicePhotos;
  /** Who the server says is signed in, and so whom it marks each photograph for, and who added the photographs it sends. */
  server: { member: string; uploader: string };
  /** From now on the server says that this photograph is not there. */
  remove: (photoId: string) => void;
  /** From now on the phone's storage refuses everything it is asked. */
  refuse: () => void;
  /** From now on the phone's storage never answers. */
  hang: () => void;
};

const A = "11111111-1111-4111-8111-111111111111";
const B = "33333333-3333-4333-8333-333333333333";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const photo = (number: number, variant: DevicePhoto["variant"] = "thumb", version = "1"): DevicePhoto => ({
  id: `7d3f5a52-0c2e-4f6e-9a55-${String(number).padStart(12, "0")}`,
  variant,
  version,
});

export function devicePhotosContract(version: string, makeWorld: () => DeviceWorld): void {
  const signedInAs = async (member: string) => {
    const world = makeWorld();
    world.server.member = member;
    const photos = world.start();
    await photos.openFor(member);
    return { world, photos };
  };
  const has = async (photos: DevicePhotos, one: DevicePhoto) => (await photos.get(one)) !== null;

  describe(`the store of photographs on a device: ${version}`, () => {
    it("gives back what it saved, that size and version and no other, and still does after the app is started again", async () => {
      const { world, photos } = await signedInAs(A);
      assert.equal(await has(photos, photo(1)), false);
      await photos.save(photo(1));
      for (const store of [photos, world.start()]) {
        assert.ok((await store.get(photo(1)))!.size > 0);
        assert.equal(await has(store, photo(1, "display")), false);
        assert.equal(await has(store, photo(1, "thumb", "2")), false);
        assert.equal(await has(store, photo(2)), false);
      }
    });

    it("keeps nothing until it is opened for a member", async () => {
      const world = makeWorld();
      world.server.member = A;
      const photos = world.start();
      await photos.save(photo(1));
      assert.equal(await has(photos, photo(1)), false);
      assert.deepEqual(await photos.used(), { photographs: 0, bytes: 0 });
    });

    it("keeps nothing that the server marked for somebody else", async () => {
      const { world, photos } = await signedInAs(A);
      world.server.member = B;
      await photos.save(photo(1));
      assert.equal(await has(photos, photo(1)), false);
    });

    it("gives the next member nothing of the last one's", async () => {
      const { world, photos } = await signedInAs(A);
      await photos.save(photo(1));
      world.server.member = B;
      await photos.openFor(B);
      assert.equal(await has(photos, photo(1)), false);
    });

    it("keeps what it has when it is opened again for the same member", async () => {
      const { photos } = await signedInAs(A);
      await photos.save(photo(1));
      await photos.openFor(A);
      assert.equal(await has(photos, photo(1)), true);
    });

    it("is on until the member turns it off, and then stays off, empty, for every member until it is turned on", async () => {
      const { world, photos } = await signedInAs(A);
      assert.equal(photos.supported, true);
      assert.equal(photos.isOn(), true);
      await photos.save(photo(1));
      await photos.turnOff();
      const restarted = world.start();
      assert.equal(restarted.isOn(), false);
      for (const member of [A, B]) {
        world.server.member = member;
        await restarted.openFor(member);
        await restarted.save(photo(1));
        assert.equal(await has(restarted, photo(1)), false);
      }
      await restarted.turnOn(B);
      assert.equal(restarted.isOn(), true);
      await restarted.save(photo(1));
      assert.equal(await has(restarted, photo(1)), true);
    });

    it("forgets one photograph in every size, or everything one member added, and nothing else", async () => {
      const { world, photos } = await signedInAs(A);
      for (const variant of ["thumb", "display"] as const) for (const number of [1, 2]) await photos.save(photo(number, variant));
      world.server.uploader = FRIEND;
      await photos.save(photo(3));
      await photos.forget(photo(1).id);
      assert.deepEqual([await has(photos, photo(1)), await has(photos, photo(1, "display")), await has(photos, photo(2)), await has(photos, photo(3))], [false, false, true, true]);
      await photos.forgetAllBy(FRIEND);
      assert.deepEqual([await has(photos, photo(2)), await has(photos, photo(2, "display")), await has(photos, photo(3))], [true, true, false]);
    });

    it("says which photographs it has, each once, the one kept last before the others, and forgets several together", async () => {
      const { photos } = await signedInAs(A);
      assert.deepEqual(await photos.ids(), []);
      for (const one of [photo(3), photo(1), photo(2), photo(1, "display")]) await photos.save(one);
      assert.deepEqual(await photos.ids(), [photo(1).id, photo(2).id, photo(3).id]);
      await photos.forget(photo(1).id, photo(2).id);
      assert.deepEqual(await photos.ids(), [photo(3).id]);
    });

    it("forgets every copy of a photograph that the server says is not there, and nothing else", async () => {
      const { world, photos } = await signedInAs(A);
      for (const variant of ["thumb", "display"] as const) for (const number of [1, 2]) await photos.save(photo(number, variant));
      world.remove(photo(1).id);
      await photos.save(photo(1, "display", "2"));
      assert.deepEqual([await has(photos, photo(1)), await has(photos, photo(1, "display")), await has(photos, photo(2)), await has(photos, photo(2, "display"))], [false, false, true, true]);
    });

    it("says how much it holds, counting a photograph in two sizes once", async () => {
      const { photos } = await signedInAs(A);
      await photos.save(photo(1));
      const one = await photos.used();
      assert.equal(one.photographs, 1);
      assert.ok(one.bytes > 0);
      await photos.save(photo(1, "display"));
      await photos.save(photo(2));
      const more = await photos.used();
      assert.equal(more.photographs, 2);
      assert.ok(more.bytes > one.bytes);
    });

    for (const clearing of ["clear", "clearOnSignOut"] as const) {
      it(`leaves nothing after ${clearing}, and keeps nothing more until it is opened again`, async () => {
        const { world, photos } = await signedInAs(A);
        for (const variant of ["thumb", "display"] as const) await photos.save(photo(1, variant));
        await photos[clearing]();
        await photos.save(photo(2));
        for (const store of [photos, world.start()]) {
          for (const one of [photo(1), photo(1, "display"), photo(2)]) assert.equal(await has(store, one), false);
          assert.deepEqual(await store.used(), { photographs: 0, bytes: 0 });
        }
        assert.equal(photos.isOn(), true, "the switch is the device's, and signing out does not change it");
      });
    }

    it("never holds up a sign-out for longer than the member is asked to wait", async (test) => {
      const { world, photos } = await signedInAs(A);
      world.hang();
      test.mock.timers.enable({ apis: ["setTimeout"] });
      let left = false;
      const leaving = photos.clearOnSignOut().then(() => (left = true));
      test.mock.timers.tick(SIGN_OUT_WAITS.device - 1);
      await new Promise(setImmediate);
      assert.equal(left, false);
      test.mock.timers.tick(1);
      await leaving;
    });

    it("never fails the screen it is on when the storage refuses", async () => {
      const { world, photos } = await signedInAs(A);
      world.refuse();
      await Promise.all([photos.openFor(A), photos.save(photo(1)), photos.forget(photo(1).id), photos.forgetAllBy(A), photos.turnOff(), photos.turnOn(A), photos.clear(), photos.clearOnSignOut()]);
      assert.equal(await photos.get(photo(1)), null);
      assert.deepEqual(await photos.ids(), []);
      assert.deepEqual(await photos.used(), { photographs: 0, bytes: 0 });
    });
  });
}
