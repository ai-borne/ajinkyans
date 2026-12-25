import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_BY, DEVICE_PHOTO_DAYS, DEVICE_PHOTO_FOR, DEVICE_PHOTO_LIMITS, devicePhotoName, photoImagePath } from "@ajinkyans/core";
import { fakeDevice, startWorker, type FakeDevice, type Network } from "../screen-test/fake-device.ts";
import { DEVICE_PHOTO_CACHES, DEVICE_PHOTO_LOCK } from "./device-photo-stores.ts";
import { DEVICE_PHOTOS_OPENED, DEVICE_PHOTO_KEPT_AT } from "./device-photos-web.ts";

// The one private thing the real public/sw.js may keep: the thumbnails and screen-size copies the server marked for the member
// whose store is open. What a page does to that store is lib/device-photos.test.ts.

const MEMBER = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const UPLOADER = "22222222-2222-4222-8222-222222222222";
const VERSION = "1766052000123456";
const DAY_MS = 24 * 60 * 60 * 1000;

const id = (number: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(number).padStart(12, "0")}`;
const address = (number = 1, variant: "thumb" | "display" = "thumb", version = VERSION) => photoImagePath(id(number), variant, version);
const name = (number = 1, variant: "thumb" | "display" = "thumb", version = VERSION) => devicePhotoName({ variant, id: id(number), version });

const marked = (changes: Record<string, string | null> = {}, init: { status?: number; body?: BodyInit } = {}) => {
  const headers = new Headers({ "content-type": "image/jpeg", "server-timing": "total;dur=1", [DEVICE_PHOTO_FOR]: MEMBER, [DEVICE_PHOTO_BY]: UPLOADER });
  for (const [key, value] of Object.entries(changes)) if (value === null) headers.delete(key);
    else headers.set(key, value);
  return new Response(init.body ?? "picture", { status: init.status ?? 200, headers });
};

const openStore = (device: FakeDevice, member = MEMBER) => device.caches.open(DEVICE_PHOTO_CACHES + member);
async function ready(network: Network = () => marked()) {
  const device = fakeDevice();
  await openStore(device);
  return startWorker(device, network);
}
const kept = (worker: ReturnType<typeof startWorker>) => worker.device.names(DEVICE_PHOTO_CACHES);
const network = (worker: ReturnType<typeof startWorker>) => worker.asked.length;

describe("the numbers and names the worker cannot import", () => {
  it("are the ones the rest of the app uses", () => {
    const worker = startWorker();
    assert.deepEqual({ ...worker.read<object>("PHOTO_LIMITS") }, DEVICE_PHOTO_LIMITS);
    assert.equal(worker.read<number>("PHOTO_MAX_AGE_MS"), DEVICE_PHOTO_DAYS * DAY_MS);
    assert.equal(worker.read<string>("PHOTO_FOR"), DEVICE_PHOTO_FOR);
    assert.equal(worker.read<string>("PHOTO_BY"), DEVICE_PHOTO_BY);
    assert.equal(worker.read<string>("PHOTO_CACHE_PREFIX"), DEVICE_PHOTO_CACHES);
    assert.equal(worker.read<string>("PHOTO_LOCK"), DEVICE_PHOTO_LOCK);
    assert.equal(worker.read<string>("PHOTOS_OPENED"), DEVICE_PHOTOS_OPENED);
    assert.equal(worker.read<string>("PHOTO_KEPT_AT"), DEVICE_PHOTO_KEPT_AT);
  });
});

describe("a photograph seen once", () => {
  it("is asked of the server the first time and opens from the device after that, at both sizes", async () => {
    const worker = await ready();
    for (const variant of ["thumb", "display"] as const) {
      assert.equal(await (await worker.see(address(1, variant)))?.text(), "picture");
      const again = await worker.see(address(1, variant));
      assert.equal(await again?.text(), "picture");
      assert.equal(again?.headers.get("content-type"), "image/jpeg");
    }
    assert.equal(network(worker), 2);
    assert.deepEqual(kept(worker), [name(1, "thumb"), name(1, "display")]);
  });

  it("opens from the device for the share sheet too, which reads it with a script", async () => {
    const worker = await ready();
    await worker.see(address(1, "display"));
    await worker.see(address(1, "display"), { destination: "", mode: "cors" });
    assert.equal(network(worker), 1);
  });

  it("is kept by its size, id and version alone, so a signed address that changes finds the same copy", async () => {
    const worker = await ready();
    const signed = (until: number, signature: string) => photoImagePath(id(1), "thumb", VERSION, { by: UPLOADER, until, signature });
    assert.match(signed(1, "abc"), /sig=abc/);
    await worker.see(signed(1, "abc"));
    await worker.see(signed(2, "xyz"));
    await worker.see(address());
    assert.equal(network(worker), 1);
    assert.deepEqual(kept(worker), [name()]);
  });

  it("is kept with only what the app needs to know about it, and is not for the browser's own cache", async () => {
    const worker = await ready();
    await worker.see(address());
    const [store] = [...worker.device.stores.values()];
    const headers = [...store!.values()][0]!.headers;
    assert.deepEqual([...headers.keys()].sort(), ["cache-control", "content-length", "content-type", DEVICE_PHOTO_BY, "x-content-type-options", "x-kept-at"].sort());
    assert.equal(headers.get("content-length"), String("picture".length));
    assert.equal(headers.get("cache-control"), "private, no-store");
  });

  it("is asked for past the browser's own cache, where an older version of the app left year-long copies", async () => {
    const worker = await ready();
    await worker.see(address());
    assert.deepEqual(worker.asked, [{ path: address(), cache: "reload" }]);
  });
});

describe("what is never kept", () => {
  it("is anything the server did not mark for this very member", async () => {
    const unfit: Record<string, string | null>[] = [{ [DEVICE_PHOTO_FOR]: null }, { [DEVICE_PHOTO_FOR]: OTHER }, { "content-type": "text/html" }, { "content-type": null }];
    for (const changes of unfit) {
      const worker = await ready(() => marked(changes));
      const { answer, finished } = worker.load(address());
      assert.equal((await answer)?.status, 200);
      setImmediate(worker.timeUp);
      await finished();
      assert.deepEqual(kept(worker), [], JSON.stringify(changes));
      assert.equal(worker.device.stores.size, 1, "a store was opened by the worker");
    }
  });

  it("is an answer that is not the photograph: a refusal, a missing file, a failure", async () => {
    for (const status of [403, 404, 503]) {
      const worker = await ready(() => marked({}, { status }));
      assert.equal((await worker.see(address()))?.status, status);
      assert.deepEqual(kept(worker), []);
    }
  });

  it("is a photograph whose download was cut short", async () => {
    const cut = () => new ReadableStream({ start: (stream) => stream.enqueue(new TextEncoder().encode("pic")), pull: (stream) => stream.error(new Error("cut")) }, { highWaterMark: 0 });
    const worker = await ready(() => marked({}, { body: cut() }));
    await worker.see(address());
    assert.deepEqual(kept(worker), []);
  });

  it("is an address with no version, two versions or an odd one, or one typed into the address bar", async () => {
    const worker = await ready();
    const bare = photoImagePath(id(1), "thumb");
    for (const path of [bare, `${bare}?v=`, `${bare}?v=abc`, `${bare}?v=1&v=2`]) assert.equal(worker.load(path).answer, undefined, path);
    for (const destination of ["document", "iframe", "embed", "object"]) assert.equal(worker.load(address(), { mode: "navigate", destination }).answer, undefined, destination);
  });

  it("is anything at all while no store is open: signed out, or switched off", async () => {
    const worker = startWorker(fakeDevice(), () => marked());
    const { answer, finished } = worker.load(address());
    assert.equal(await (await answer)?.text(), "picture");
    setImmediate(worker.timeUp);
    await finished();
    assert.equal(worker.device.stores.size, 0);
  });

  it("comes back into a store that was wiped while the photograph was on its way", async () => {
    let arrive: (response: Response) => void = () => undefined;
    const worker = await ready(() => new Promise<Response>((resolve) => (arrive = resolve)));
    const { answer, finished } = worker.load(address());
    await new Promise(setImmediate);
    worker.device.stores.clear();
    arrive(marked());
    await answer;
    setImmediate(worker.timeUp);
    await finished();
    assert.equal(worker.device.stores.size, 0);
  });
});

describe("a store opened after the first photographs have arrived", () => {
  it("still gets them, since a page's pictures come before its script can open the store", async () => {
    const worker = startWorker(fakeDevice(), () => marked());
    const { answer, finished } = worker.load(address());
    await answer;
    await new Promise(setImmediate);
    await openStore(worker.device);
    await worker.run("message", { data: DEVICE_PHOTOS_OPENED });
    await finished();
    assert.deepEqual(kept(worker), [name()]);
  });

  it("gets none that were on their way to another member's page", async () => {
    const worker = startWorker(fakeDevice(), () => marked());
    const { finished } = worker.load(address());
    await new Promise(setImmediate);
    await openStore(worker.device, OTHER);
    await worker.run("message", { data: DEVICE_PHOTOS_OPENED });
    await finished();
    assert.deepEqual(kept(worker), []);
  });
});

describe("the limits", () => {
  const seed = async (worker: ReturnType<typeof startWorker>, variant: "thumb" | "display", count: number, keptAt = worker.clock.now) => {
    const store = await openStore(worker.device);
    for (let number = 1; number <= count; number += 1) await store.put(name(number, variant), new Response("old", { headers: { "x-kept-at": String(keptAt) } }));
  };

  it("hold for each size on its own, and the oldest go first", async () => {
    for (const [variant, limit] of Object.entries(DEVICE_PHOTO_LIMITS) as ["thumb" | "display", number][]) {
      const worker = await ready();
      await seed(worker, variant, limit);
      await worker.see(address(limit + 1, variant));
      await worker.see(address(limit + 2, variant));
      const now = kept(worker);
      assert.equal(now.length, limit);
      assert.equal(now[0], name(3, variant));
      assert.equal(now.at(-1), name(limit + 2, variant));
    }
  });

  it("let go of the copy a changed photograph replaces", async () => {
    const worker = await ready();
    await worker.see(address(1, "thumb", "1"));
    await worker.see(address(1, "display", "1"));
    await worker.see(address(1, "thumb", "2"));
    assert.deepEqual(kept(worker), [name(1, "display", "1"), name(1, "thumb", "2")]);
  });

  it("end a copy's stay after 30 days: it is not shown again, and it goes when the app is next opened", async () => {
    const worker = await ready();
    await worker.see(address(1));
    worker.clock.now += DEVICE_PHOTO_DAYS * DAY_MS - 1;
    await worker.see(address(1));
    await worker.see(address(2));
    assert.equal(network(worker), 2, "a copy was asked for again before its time was up");
    worker.clock.now += 1;
    await worker.run("message", { data: DEVICE_PHOTOS_OPENED });
    assert.deepEqual(kept(worker), [name(2)]);
    worker.clock.now += DEVICE_PHOTO_DAYS * DAY_MS;
    await worker.see(address(2));
    assert.equal(network(worker), 3, "an outdated copy was shown");
  });
});

describe("a copy asked for again once its time is up", () => {
  it("goes to the back of the line, so it does not hide older copies whose time is also up", async () => {
    const worker = await ready();
    await worker.see(address(1));
    await worker.see(address(2));
    worker.clock.now += DEVICE_PHOTO_DAYS * DAY_MS;
    await worker.see(address(1));
    assert.deepEqual(kept(worker), [name(1)]);
  });
});

describe("keeping the photographs to one member", () => {
  it("wipes them all when the server says the session has ended", async () => {
    let status = 200;
    const worker = await ready(() => marked({}, { status }));
    await worker.see(address(1));
    status = 401;
    assert.equal((await worker.see(address(2)))?.status, 401);
    assert.equal(worker.device.stores.size, 0);
  });

  it("shows nothing from the device while two members' stores are there, until the page has settled whose it is", async () => {
    const worker = await ready();
    await worker.see(address());
    await openStore(worker.device, OTHER);
    await worker.see(address());
    assert.equal(network(worker), 2);
  });
});

// Safari asks for a page's first photographs twice over. Two saves of one photograph at the same moment can leave it in a cache's
// list twice where the cache is on a disk, and deleting either by its name deletes the photograph.
describe("a photograph asked for twice at once", () => {
  it("is saved once, and stays kept", async () => {
    const worker = await ready();
    const store = await openStore(worker.device);
    const saved: unknown[] = [];
    worker.device.caches.open = async () => ({ ...store, put: async (asked, response) => (saved.push(asked), store.put(asked, response)) }) as Cache;
    await Promise.all([worker.see(address()), worker.see(address())]);
    assert.deepEqual(saved, [name()]);
    assert.deepEqual(kept(worker), [name()]);
  });

  it("can be saved again later, when it has gone in between", async () => {
    const worker = await ready();
    await worker.see(address());
    await (await openStore(worker.device)).delete(name());
    await worker.see(address());
    assert.deepEqual(kept(worker), [name()]);
  });

  it("is not taken for an outdated copy of itself where a cache already lists it twice", async () => {
    const worker = await ready();
    const store = await openStore(worker.device);
    worker.device.caches.open = async () => ({ ...store, keys: async () => (await store.keys()).flatMap((one) => [one, one]) }) as Cache;
    await worker.see(address(1));
    await worker.see(address(2));
    assert.deepEqual(kept(worker), [name(1), name(2)]);
  });
});

describe("a phone that will not keep photographs", () => {
  it("still shows them when it is full", async () => {
    const worker = await ready();
    worker.device.fill();
    assert.equal(await (await worker.see(address()))?.text(), "picture");
    assert.deepEqual(kept(worker), []);
  });

  it("still shows them when its storage or its locks fail", async () => {
    const worker = await ready();
    worker.device.caches.keys = () => Promise.reject(new Error("blocked"));
    worker.device.locks.request = () => Promise.reject(new Error("blocked"));
    assert.equal(await (await worker.see(address()))?.text(), "picture");
  });
});
