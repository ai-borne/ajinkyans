import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UNSENT_PHOTO_DAYS, type PhotoCopies } from "@ajinkyans/core";
import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import type { UnsentPhoto, UploadStore } from "@/lib/upload-store";

// What every version of the store of photographs still to be sent (lib/upload-store.ts) owes the app. The website's version passes it
// now. An Android or iPhone version runs the very same tests: it only has to say how to make a phone.

/** One made-up phone. */
export type UnsentWorld = {
  /** The store as one open page (or app) has it. Asked for twice, two are open on the same phone. */
  open: () => UploadStore;
  /** That page is closed, as when the app is swiped away in the middle of something. */
  close: (store: UploadStore) => void;
  /** Time goes by. */
  pass: (ms: number) => void;
  /** From now on the phone's storage refuses everything it is asked. */
  refuse: () => void;
  /** From now on the phone's storage never answers. */
  hang: () => void;
};

const A = "11111111-1111-4111-8111-111111111111";
const B = "33333333-3333-4333-8333-333333333333";
const DAY_MS = 24 * 60 * 60 * 1000;

const jpeg = (words: string) => new Blob([words], { type: "image/jpeg" });
const copiesOf = (number: number): PhotoCopies<Blob> => ({ master: jpeg(`master ${number}`), display: jpeg(`display ${number}`), thumb: jpeg(`thumb ${number}`) });
export const unsentPhoto = (number: number, over: Partial<UnsentPhoto> = {}): UnsentPhoto => ({
  id: `7d3f5a52-0c2e-4f6e-9a55-${String(number).padStart(12, "0")}`,
  memberId: A,
  name: `IMG_${number}.jpg`,
  details: { batchYear: "2001", house: "karve", occasion: "sports", occasionNote: "Sports day", schoolNumbers: "1204" },
  post: { postKey: "5b0e8a52-0c2e-4f6e-9a55-000000000001", position: String(number) },
  captureDay: "1998-06-21",
  thumb: jpeg(`thumb ${number}`),
  ...over,
});
const keep = (store: UploadStore, number: number, over?: Partial<UnsentPhoto>) => store.keep(unsentPhoto(number, over), copiesOf(number));
const ids = (photos: readonly UnsentPhoto[]) => photos.map(({ id }) => id);
const idsOf = (...numbers: number[]) => numbers.map((number) => unsentPhoto(number).id);
const words = async (blob: Blob) => [blob.type, await blob.text()];

export function uploadStoreContract(version: string, makeWorld: () => UnsentWorld): void {
  const signedInAs = async (member: string) => {
    const world = makeWorld();
    const store = world.open();
    await store.openFor(member);
    return { world, store };
  };

  describe(`the store of photographs still to be sent: ${version}`, () => {
    it("gives back, once the app was closed, every photograph with its words, its place in its post and its date", async () => {
      const { world, store } = await signedInAs(A);
      assert.equal(await keep(store, 0), true);
      world.pass(1);
      assert.equal(await keep(store, 1, { captureDay: null }), true);
      world.close(store);
      const again = world.open();
      const found = await again.openFor(A);
      const plain = ({ thumb: _thumb, ...rest }: UnsentPhoto) => rest;
      assert.deepEqual(found.map(plain), [unsentPhoto(0), unsentPhoto(1, { captureDay: null })].map(plain));
      assert.deepEqual(await words(found[1]!.thumb), ["image/jpeg", "thumb 1"]);
      const copies = await again.copies(found[0]!.id);
      assert.deepEqual(await Promise.all([copies!.master, copies!.display, copies!.thumb].map(words)), [
        ["image/jpeg", "master 0"],
        ["image/jpeg", "display 0"],
        ["image/jpeg", "thumb 0"],
      ]);
    });

    it("gives them in the order they were chosen, whatever their names", async () => {
      const { world, store } = await signedInAs(A);
      for (const number of [2, 0, 1]) {
        await keep(store, number);
        world.pass(1);
      }
      world.close(store);
      assert.deepEqual(ids(await world.open().openFor(A)), idsOf(2, 0, 1));
    });

    it("hands each to one open page only, so nothing is sent by two", async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      const second = world.open();
      assert.deepEqual(await second.openFor(A), []);
      await keep(second, 2);
      world.close(store);
      const third = world.open();
      assert.deepEqual(ids(await third.openFor(A)), idsOf(1));
      assert.deepEqual(await world.open().openFor(A), []);
    });

    it("lets a page that stops sending hand them on, to itself as well", async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      await store.letGo();
      assert.deepEqual(ids(await store.openFor(A)), idsOf(1));
      assert.deepEqual(await world.open().openFor(A), []);
    });

    it("never gives a member what another left, and removes it", async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      world.close(store);
      const theirs = world.open();
      assert.deepEqual(await theirs.openFor(B), []);
      assert.equal(await theirs.count(), 0);
      assert.equal(await theirs.copies(unsentPhoto(1).id), null);
      assert.deepEqual(await world.open().openFor(A), []);
    });

    it("keeps nothing for anyone but the member it is open for: not before, and not for a page left open from another's visit", async () => {
      const world = makeWorld();
      const late = world.open();
      assert.equal(await keep(late, 1), false);
      await late.openFor(A);
      await world.open().openFor(B);
      assert.equal(await keep(late, 1), false);
      assert.equal(await late.count(), 0);
    });

    it(`keeps one for ${UNSENT_PHOTO_DAYS} days and no longer, even if its words were changed meanwhile`, async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      world.pass(DAY_MS);
      await keep(store, 2);
      await store.reword(unsentPhoto(1));
      world.pass((UNSENT_PHOTO_DAYS - 1) * DAY_MS - 1);
      world.close(store);
      const intime = world.open();
      assert.deepEqual(ids(await intime.openFor(A)), idsOf(1, 2));
      world.close(intime);
      world.pass(1);
      const after = world.open();
      assert.deepEqual(ids(await after.openFor(A)), idsOf(2));
      assert.equal(await after.copies(unsentPhoto(1).id), null);
      assert.equal(await after.count(), 1);
    });

    it("changes a photograph's words and its place, and nothing else of it", async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      const details = { ...unsentPhoto(1).details, occasionNote: "Annual day" };
      const post = { postKey: "5b0e8a52-0c2e-4f6e-9a55-000000000002", position: "0" };
      await store.reword({ id: unsentPhoto(1).id, details, post });
      await store.reword({ id: unsentPhoto(9).id, details, post });
      world.close(store);
      const [found, ...others] = await world.open().openFor(A);
      assert.deepEqual({ ...found, thumb: null }, { ...unsentPhoto(1), details, post, thumb: null });
      assert.deepEqual(others, []);
    });

    it("forgets one that was sent or taken out, and leaves the rest", async () => {
      const { world, store } = await signedInAs(A);
      await keep(store, 1);
      await keep(store, 2);
      assert.equal(await store.count(), 2);
      await store.forget(unsentPhoto(1).id);
      assert.equal(await store.count(), 1);
      assert.equal(await store.copies(unsentPhoto(1).id), null);
      world.close(store);
      assert.deepEqual(ids(await world.open().openFor(A)), idsOf(2));
    });

    for (const leaving of ["clear", "clearOnSignOut"] as const) {
      it(`${leaving} removes everything, for every open page, and keeps nothing more until it is opened again`, async () => {
        const { world, store } = await signedInAs(A);
        await keep(store, 1);
        const other = world.open();
        await other[leaving]();
        assert.equal(await store.copies(unsentPhoto(1).id), null);
        assert.equal(await keep(store, 2), false);
        assert.equal(await store.count(), 0);
        assert.deepEqual(await store.openFor(A), []);
        assert.equal(await keep(store, 3), true);
      });
    }

    it("gets by without a phone that refuses: it says that it keeps nothing, and never fails", async () => {
      const { world, store } = await signedInAs(A);
      world.refuse();
      assert.equal(await keep(store, 1), false);
      assert.deepEqual(await store.openFor(A), []);
      assert.equal(await store.copies(unsentPhoto(1).id), null);
      assert.equal(await store.count(), 0);
      for (const call of [() => store.forget("x"), () => store.reword(unsentPhoto(1)), () => store.letGo(), () => store.clear(), () => store.clearOnSignOut()]) await call();
    });

    it("never holds up a sign-out", async (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const { world, store } = await signedInAs(A);
      world.hang();
      let [left, counted] = [false, -1];
      const leaving = store.clearOnSignOut().then(() => (left = true));
      const counting = store.count().then((count) => (counted = count));
      await Promise.resolve();
      assert.equal(left, false);
      t.mock.timers.tick(SIGN_OUT_WAITS.device);
      await Promise.all([leaving, counting]);
      assert.deepEqual([left, counted], [true, 0]);
    });
  });
}
