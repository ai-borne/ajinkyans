import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_DAYS, DEVICE_PHOTO_FOR, devicePhotoName, photoImagePath } from "@ajinkyans/core";
import { fakeDevice, startWorker, type FakeDevice } from "../screen-test/fake-device.ts";
import { DEVICE_PHOTO_CACHES } from "./device-photo-stores.ts";
import { noDevicePhotos } from "./device-photos.ts";
import { DEVICE_PHOTO_KEPT_AT, webDevicePhotos } from "./device-photos-web.ts";

// What a page does to the photographs kept on the device, and that together with the real service worker one member's never
// reach the next.

const NOW = Date.UTC(2026, 11, 24);
const DAY_MS = 24 * 60 * 60 * 1000;
const A = "11111111-1111-4111-8111-111111111111";
const B = "33333333-3333-4333-8333-333333333333";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const id = (number: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(number).padStart(12, "0")}`;
const name = (number: number, variant: "thumb" | "display" = "thumb") => devicePhotoName({ variant, id: id(number), version: "1" });

function on(device: FakeDevice, announce: () => void = () => undefined) {
  return webDevicePhotos({ caches: device.caches, locks: device.locks, settings: device.settings, announce, load: async () => new Response(), now: () => NOW });
}
async function keep(device: FakeDevice, member: string, number: number, variant: "thumb" | "display" = "thumb", by = member) {
  const store = await device.caches.open(DEVICE_PHOTO_CACHES + member);
  await store.put(name(number, variant), new Response("12345", { headers: { "content-length": "5", [DEVICE_PHOTO_BY]: by } }));
}
const kept = (device: FakeDevice) => device.names(DEVICE_PHOTO_CACHES);
const stores = (device: FakeDevice) => [...device.stores.keys()];

describe("opening the store for a member", () => {
  it("opens theirs, says so once it is open, and leaves what they already have", async () => {
    const device = fakeDevice();
    await keep(device, A, 1);
    const seen: string[][] = [];
    await on(device, () => seen.push(stores(device))).openFor(A);
    assert.deepEqual(kept(device), [name(1)]);
    assert.deepEqual(seen, [[DEVICE_PHOTO_CACHES + A]]);
  });

  it("first removes everything another member left, and touches no other cache", async () => {
    const device = fakeDevice();
    device.stores.set("ajinkyans-public-v3", new Map());
    await keep(device, A, 1);
    await on(device).openFor(B);
    assert.deepEqual(stores(device), ["ajinkyans-public-v3", DEVICE_PHOTO_CACHES + B]);
    assert.deepEqual(kept(device), []);
  });
});

describe("the switch", () => {
  it("is on until it is turned off", () => {
    assert.equal(on(fakeDevice()).isOn(), true);
  });

  it("turned off, removes everything and opens no store again, for this member or the next, until it is turned on", async () => {
    const device = fakeDevice();
    const photos = on(device);
    await keep(device, A, 1);
    await photos.turnOff();
    assert.equal(photos.isOn(), false);
    for (const member of [A, B]) {
      await on(device).openFor(member);
      assert.deepEqual(stores(device), []);
    }
    await photos.turnOn(B);
    assert.equal(photos.isOn(), true);
    assert.deepEqual(stores(device), [DEVICE_PHOTO_CACHES + B]);
  });
});

describe("forgetting", () => {
  it("one photograph: every size of it, and no other", async () => {
    const device = fakeDevice();
    for (const variant of ["thumb", "display"] as const) for (const number of [1, 2]) await keep(device, A, number, variant);
    await on(device).forget(id(1));
    assert.deepEqual(kept(device), [name(2, "thumb"), name(2, "display")]);
  });

  it("everything one member added, however much there is, and nobody else's", async () => {
    const device = fakeDevice();
    for (let number = 1; number <= 120; number += 1) await keep(device, A, number, "thumb", number % 2 ? FRIEND : B);
    await on(device).forgetAllBy(FRIEND);
    assert.equal(kept(device).length, 60);
    assert.ok(kept(device).every((each) => Number(each.split("/")[3]!.slice(-3)) % 2 === 0));
  });

  it("everything: wipes every member's store, and nothing else of the app's", async () => {
    const device = fakeDevice();
    device.stores.set("ajinkyans-public-v3", new Map());
    await keep(device, A, 1);
    await keep(device, B, 2);
    await on(device).clear();
    assert.deepEqual(stores(device), ["ajinkyans-public-v3"]);
  });
});

describe("the space used", () => {
  it("counts the photographs and their bytes, and is nothing when nothing is kept", async () => {
    const device = fakeDevice();
    assert.deepEqual(await on(device).used(), { photographs: 0, bytes: 0 });
    for (let number = 1; number <= 70; number += 1) await keep(device, A, number);
    assert.deepEqual(await on(device).used(), { photographs: 70, bytes: 350 });
    await keep(device, A, 1, "display");
    assert.deepEqual(await on(device).used(), { photographs: 70, bytes: 355 }, "one photograph in two sizes is one photograph");
  });

  it("never brings back a store that is wiped while it is being counted", async () => {
    for (let head = 0; head < 12; head += 1) {
      const device = fakeDevice();
      await keep(device, A, 1);
      const wiping = on(device).clear();
      for (let turn = 0; turn < head; turn += 1) await Promise.resolve();
      await Promise.all([wiping, on(device).used()]);
      assert.deepEqual(stores(device), [], `counted ${head} turns after the wipe began`);
    }
  });
});

describe("a kept copy", () => {
  // The service worker shows a copy for 30 days; a page that reads one itself goes by the same rule.
  it("is not given out once its time is up, or with no sign of when it was kept", async () => {
    const device = fakeDevice();
    const store = await device.caches.open(DEVICE_PHOTO_CACHES + A);
    const copy = (keptAt: number | null) => new Response("12345", { headers: keptAt === null ? {} : { [DEVICE_PHOTO_KEPT_AT]: String(keptAt) } });
    const photo = { variant: "thumb", id: id(1), version: "1" } as const;
    const held = async (keptAt: number | null) => {
      await store.put(name(1), copy(keptAt));
      return (await on(device).get(photo)) !== null;
    };
    assert.deepEqual([await held(NOW - DEVICE_PHOTO_DAYS * DAY_MS + 1), await held(NOW - DEVICE_PHOTO_DAYS * DAY_MS), await held(null)], [true, false, false]);
  });
});

describe("a browser that cannot keep photographs, or refuses to", () => {
  it("does nothing, and says that it cannot", async () => {
    assert.equal(noDevicePhotos.supported, false);
    assert.equal(noDevicePhotos.isOn(), false);
    await Promise.all([noDevicePhotos.openFor(A), noDevicePhotos.turnOn(A), noDevicePhotos.turnOff(), noDevicePhotos.forget(id(1)), noDevicePhotos.forgetAllBy(A), noDevicePhotos.clear(), noDevicePhotos.clearOnSignOut(), noDevicePhotos.save({ variant: "thumb", id: id(1), version: "1" })]);
    assert.equal(await noDevicePhotos.get({ variant: "thumb", id: id(1), version: "1" }), null);
    assert.deepEqual(await noDevicePhotos.used(), { photographs: 0, bytes: 0 });
  });

  it("never fails the page it is on when the storage throws", async () => {
    const device = fakeDevice();
    device.caches.keys = () => Promise.reject(new Error("blocked"));
    device.settings.getItem = () => {
      throw new Error("blocked");
    };
    const photos = on(device);
    assert.equal(photos.isOn(), true);
    await Promise.all([photos.openFor(A), photos.turnOff(), photos.forget(id(1)), photos.forgetAllBy(A), photos.clear()]);
    assert.deepEqual(await photos.used(), { photographs: 0, bytes: 0 });
  });
});

describe("with the real service worker on the same phone", () => {
  it("keeps what A sees, gives B none of it after A signs out, and keeps B's own", async () => {
    let member = A;
    const device = fakeDevice();
    const photos = on(device);
    const worker = startWorker(device, () => new Response(`seen by ${member}`, { headers: { "content-type": "image/jpeg", [DEVICE_PHOTO_FOR]: member } }));
    const look = async () => (await worker.see(photoImagePath(id(1), "thumb", "1")))?.text();

    await photos.openFor(A);
    await look();
    assert.equal(await look(), `seen by ${A}`);
    assert.equal(worker.asked.length, 1);

    await photos.clear();
    assert.deepEqual(kept(device), []);
    member = B;
    await photos.openFor(B);
    assert.equal(await look(), `seen by ${B}`);
    assert.equal(worker.asked.length, 2);
    assert.deepEqual(stores(device), [DEVICE_PHOTO_CACHES + B]);
  });
});
