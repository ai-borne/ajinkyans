import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { copy } from "../content/copy/index.ts";
import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import { UploadFailure } from "../lib/upload-failure.ts";
import { noUploadStore } from "../lib/upload-store.ts";
import { settle } from "../screen-test/fake-line.ts";
import { fakeUnsentDevice } from "../screen-test/fake-unsent-device.ts";
import { unsentPhoto } from "../screen-test/upload-store-contract.ts";
import type { PreparedUpload } from "./prepare-upload.ts";
import { createUploadCopies } from "./upload-copies.ts";

const MEMBER = unsentPhoto(0).memberId;
const jpeg = (words: string) => new Blob([words], { type: "image/jpeg" });
const item = (id: string) => ({ id, file: new File([`chosen ${id}`], `${id}.jpg`, { type: "image/jpeg" }) });

async function phone({ keeps = true } = {}) {
  const device = fakeUnsentDevice();
  const store = keeps ? device.open() : noUploadStore;
  await store.openFor(MEMBER);
  const [opened, kept] = [[] as string[], [] as string[]];
  const removed = new Set<string>();
  const breaks = new Map<string, Error>();
  let caption = "Sports day";
  const madeFor: string[] = [];
  const make = async ({ id, file }: { id: string; file: File }): Promise<PreparedUpload> => {
    opened.push(file.name);
    madeFor.push(id);
    await settle();
    const why = breaks.get(file.name);
    if (why) throw why;
    return { copies: { master: jpeg(`master of ${file.name}`), display: jpeg("display"), thumb: jpeg("thumb") }, captureDay: "1998-06-21" };
  };
  const copies = createUploadCopies({
    store: () => store,
    describe: ({ id }) => ({ id: `key-${id}`, memberId: MEMBER, name: `${id}.jpg`, details: { ...unsentPhoto(0).details, occasionNote: caption }, post: unsentPhoto(0).post }),
    isRemoved: (id) => removed.has(id),
    onKept: (id) => kept.push(id),
  });
  return { device, store, copies, make, madeFor, opened, kept, removed, breaks, say: (words: string) => (caption = words) };
}
const master = async (photo: PreparedUpload) => photo.copies.master.text();
const failure = (kind: string, message: string) => (error: unknown) => error instanceof UploadFailure && error.kind === kind && error.message === message;
const soon = async () => {
  for (let turn = 0; turn < 12; turn += 1) await settle();
};

describe("making photographs ready and keeping them until they are sent", () => {
  it("gets every one onto the device without waiting for any to be sent, opening one picture at a time", async () => {
    const { store, copies, make, opened, kept } = await phone();
    copies.start(["a", "b", "c", "d"].map(item), make);
    await settle();
    assert.deepEqual(opened, ["a.jpg"]);
    await soon();
    assert.deepEqual(opened, ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    assert.deepEqual(kept, ["a", "b", "c", "d"]);
    assert.equal(await store.count(), 4);
  });

  it("hands each over from the device, with its date, and never writes down the chosen file", async () => {
    const { device, copies, make } = await phone();
    copies.start([item("a")], make);
    const photo = await copies.take(item("a"));
    assert.equal(await master(photo), "master of a.jpg");
    assert.equal(photo.captureDay, "1998-06-21");
    const [written] = device.written().filter((record) => typeof record === "object" && "thumb" in (record as object));
    assert.deepEqual(Object.keys(written as object).sort(), ["captureDay", "details", "id", "keptAt", "memberId", "name", "post", "thumb"]);
  });

  it("goes only one ahead of the sending on a device that keeps none, so the pictures do not fill its memory", async () => {
    const { copies, make, opened, kept } = await phone({ keeps: false });
    const items = ["a", "b", "c"].map(item);
    copies.start(items, make);
    await soon();
    assert.deepEqual(opened, ["a.jpg"]);
    assert.equal(await master(await copies.take(items[0]!)), "master of a.jpg");
    await soon();
    assert.deepEqual(opened, ["a.jpg", "b.jpg"]);
    copies.forget("b");
    await soon();
    assert.deepEqual(opened, ["a.jpg", "b.jpg", "c.jpg"]);
    assert.deepEqual(kept, []);
  });

  it("tells only the one it is about that it cannot be used, and goes on with the rest", async () => {
    const { copies, make, breaks, kept } = await phone();
    breaks.set("a.jpg", new UploadFailure("cannotWork", copy.upload.unreadable));
    copies.start(["a", "b"].map(item), make);
    await soon();
    assert.deepEqual(kept, ["b"]);
    await assert.rejects(copies.take(item("a")), failure("cannotWork", copy.upload.unreadable));
    assert.equal(await master(await copies.take(item("b"))), "master of b.jpg");
  });

  it("does not make one ready twice for a second try, and writes down the words if they changed", async () => {
    const { device, store, copies, make, opened, say } = await phone();
    copies.start([item("a")], make);
    await copies.take(item("a"));
    say("Annual day");
    copies.start([item("a")], make);
    assert.equal(await master(await copies.take(item("a"))), "master of a.jpg");
    assert.deepEqual(opened, ["a.jpg"]);
    device.close(store);
    const [found] = await device.open().openFor(MEMBER);
    assert.equal(found!.details.occasionNote, "Annual day");
  });

  it("says which photograph it makes ready, also when it has to do so again, so a picture is never shown for another one", async () => {
    const { store, copies, make, madeFor } = await phone();
    copies.start(["a", "b"].map(item), make);
    await soon();
    await store.clear();
    await copies.take(item("b"));
    assert.deepEqual(madeFor, ["a", "b", "b"]);
  });

  it("sends one kept since an earlier visit from its copies, for there is no file to open", async () => {
    const { store, copies, make, opened } = await phone();
    const photo = unsentPhoto(1);
    await store.keep(photo, { master: jpeg("from last time"), display: jpeg("d"), thumb: jpeg("t") });
    copies.restore(photo);
    copies.start([{ id: photo.id, file: new File([], photo.name) }], make);
    assert.equal(await master(await copies.take({ id: photo.id, file: new File([], photo.name) })), "from last time");
    assert.deepEqual(opened, []);
  });

  it("explains one whose copies are gone from the device, and opens the file again if it still has it", async () => {
    const { store, copies, make, opened } = await phone();
    const photo = unsentPhoto(1);
    await store.keep(photo, { master: jpeg("m"), display: jpeg("d"), thumb: jpeg("t") });
    copies.restore(photo);
    const kept = { id: photo.id, file: new File([], photo.name) };
    copies.start([kept, item("a")], make);
    await soon();
    await store.clear();
    await assert.rejects(copies.take(kept), failure("cannotWork", copy.upload.copyGone));
    assert.equal(await master(await copies.take(item("a"))), "master of a.jpg");
    assert.deepEqual(opened, ["a.jpg", "a.jpg"]);
  });

  it("says they are forgotten only when the device has let go of every one, or the next visit would send it again", async () => {
    const { store, copies, make } = await phone();
    copies.start(["a", "b"].map(item), make);
    await soon();
    const forget = store.forget;
    const slow: (() => void)[] = [];
    store.forget = async (id) => {
      await new Promise<void>((go) => slow.push(go));
      await forget(id);
    };
    copies.forget("a");
    copies.forget("b");
    let said = false;
    const waiting = copies.forgotten().then(() => (said = true));
    slow[0]!();
    await soon();
    assert.equal(said, false);
    slow[1]!();
    await waiting;
    assert.equal(await store.count(), 0);
  });

  it("does not wait for ever for a device that never answers", async (t) => {
    const { store, copies, make } = await phone();
    copies.start([item("a")], make);
    await soon();
    store.forget = () => new Promise<void>(() => undefined);
    copies.forget("a");
    mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => mock.timers.reset());
    const waiting = copies.forgotten();
    mock.timers.tick(SIGN_OUT_WAITS.device);
    await waiting;
  });

  it("leaves nothing on the device of one taken out at the very moment it was being kept, or the next visit would send it", async () => {
    const { store, copies, make, kept, removed } = await phone();
    const keep = store.keep;
    store.keep = async (...photo) => {
      const done = await keep(...photo);
      removed.add("a");
      copies.forget("a");
      return done;
    };
    copies.start([item("a")], make);
    await soon();
    assert.equal(await store.count(), 0);
    assert.deepEqual(kept, []);
  });

  it("leaves nothing on the device of one taken out, even while it was being made ready", async () => {
    const { store, copies, make, removed, kept, opened } = await phone();
    copies.start(["a", "b"].map(item), make);
    await settle();
    removed.add("a");
    copies.forget("a");
    await assert.rejects(copies.take(item("a")));
    await soon();
    assert.deepEqual(opened, ["a.jpg", "b.jpg"]);
    assert.deepEqual(kept, ["b"]);
    assert.equal(await store.count(), 1);
    copies.forget("b");
    await soon();
    assert.equal(await store.count(), 0);
  });
});
