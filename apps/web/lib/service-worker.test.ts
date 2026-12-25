import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { ORIGIN, fakeDevice, startWorker } from "../screen-test/fake-device.ts";
import { PRIVATE_PREFIXES } from "./private-paths.ts";

// Runs the real public/sw.js, unchanged, on a made-up phone. Here: the app's own public files, and everything the worker must
// leave alone. The one private thing it may keep, a member's thumbnails and screen-size copies, is in service-worker-photos.test.ts.

const root = join(import.meta.dirname, "..");
const files = () => startWorker().read<string[]>("PUBLIC_FILES");
const photo = "0b0e8b2c-0000-4000-8000-000000000001";

async function installed() {
  const worker = startWorker();
  await worker.run("install");
  return worker;
}
const publicStore = (worker: ReturnType<typeof startWorker>) => worker.device.stores.get(worker.read<string>("CACHE"))!;

describe("the service worker's list of public files", () => {
  it("holds only files that exist in public/, so installing can never fail on a missing one", () => {
    for (const file of files()) {
      assert.ok(existsSync(join(root, "public", file)) && statSync(join(root, "public", file)).isFile(), `${file} is not in public/`);
    }
  });

  it("holds only the app's own pictures, fonts and manifest, never a page, a photograph or an API address", () => {
    assert.ok(files().length >= 8, "the list should hold the icons, the manifest and the fonts");
    for (const file of files()) {
      assert.match(file, /^\/[\w./-]+\.(png|svg|ico|webmanifest|woff2)$/, `${file} is not a plain public file`);
      assert.doesNotMatch(file, /\?|#|\.\./, `${file} has a query, a fragment or a way out of public/`);
    }
  });

  it("holds nothing under any private address, the API or the family link included", () => {
    for (const file of files()) {
      for (const prefix of PRIVATE_PREFIXES) {
        assert.equal(file === prefix || file.startsWith(`${prefix}/`), false, `${file} is under ${prefix}`);
      }
    }
    for (const forbidden of ["/", "/login", "/archive", "/api", "/photo", "/g", "/s", "/shared"]) assert.equal(files().includes(forbidden), false, forbidden);
  });

  it("holds no sharing image, which is for chat apps to fetch and not for the app to keep", () => {
    assert.equal(files().includes("/og.png"), false);
  });

  it("has no duplicates", () => {
    assert.equal(new Set(files()).size, files().length);
  });
});

describe("installing", () => {
  it("stores exactly that list in one cache, named with a version, and opens no store for photographs", async () => {
    const worker = await installed();
    assert.match(worker.read<string>("CACHE"), /^ajinkyans-public-v\d+$/);
    assert.deepEqual([...publicStore(worker).keys()].sort(), [...files()].map((file) => `${ORIGIN}${file}`).sort());
    assert.equal(worker.device.stores.size, 1);
  });

  it("is versioned: the version is part of the cache's name, so changing it starts a fresh cache", () => {
    const worker = startWorker();
    assert.match(worker.read<string>("CACHE"), new RegExp(`${worker.read<string>("VERSION")}$`));
  });

  it("takes over from an older worker at once, which would let photographs through without keeping them", async () => {
    const worker = await installed();
    assert.equal(worker.took.over, true);
    await worker.run("activate");
    assert.equal(worker.took.clients, true);
  });
});

describe("activating", () => {
  it("deletes every older cache of this app, and keeps the current one and the member's photographs", async () => {
    const worker = await installed();
    const photos = `${worker.read<string>("PHOTO_CACHE_PREFIX")}someone`;
    for (const name of ["ajinkyans-shell-v1", "ajinkyans-public-v0", photos, "another-app"]) worker.device.stores.set(name, new Map());
    await worker.run("activate");
    assert.deepEqual([...worker.device.stores.keys()], [worker.read<string>("CACHE"), photos, "another-app"]);
  });
});

describe("answering a request", () => {
  it("serves each public file from the cache, and goes to the network for it when it is not there", async () => {
    const worker = await installed();
    assert.equal(await (await worker.see("/icon-192.png"))?.text(), "cached:/icon-192.png");
    publicStore(worker).delete(`${ORIGIN}/icon-192.png`);
    assert.equal(await (await worker.see("/icon-192.png"))?.text(), "network:/icon-192.png");
  });

  it("never answers for a page, a list, an outline, the original of a photograph, a family link or any other private address", async () => {
    const device = fakeDevice();
    const worker = startWorker(device);
    await worker.run("install");
    // A store is open, as it is for a signed-in member, so nothing below is let off because there is nowhere to keep it.
    device.stores.set(`${worker.read<string>("PHOTO_CACHE_PREFIX")}someone`, new Map());
    const paths = ["/", "/login", "/rules", ...PRIVATE_PREFIXES.flatMap((prefix) => [prefix, `${prefix}/anything`, `${prefix}?_rsc=abc`, `${prefix}.rsc`])];
    paths.push(`/photo/${photo}`, "/archive?year=1998", "/api/v1/uploads", `/api/v1/photos/${photo}/delete`, `/api/v1/photos/${photo}/tags`);
    paths.push(`/api/v1/photos/${photo}/image/master?v=1`, `/api/v1/photos/${photo}/image/original?v=1`, `/api/v1/photos/${photo}/image/thumb/more?v=1`);
    for (const copy of ["thumb", "display"]) paths.push(`/api/v1/shared/photos/${photo}/image/${copy}?v=1`);
    for (const path of paths) {
      for (const destination of ["image", "document", ""]) assert.equal(worker.load(path, { destination }).answer, undefined, `${path} was answered by the service worker`);
    }
    assert.deepEqual(worker.asked, [], "nothing should have been fetched on the page's behalf");
    assert.deepEqual(device.names(worker.read<string>("PHOTO_CACHE_PREFIX")), []);
  });

  it("does not serve a member's page even if something put it in the cache by another route", async () => {
    const worker = await installed();
    publicStore(worker).set(`${ORIGIN}/photo/abc`, new Response("a member's page"));
    assert.equal(worker.load("/photo/abc").answer, undefined);
  });

  it("writes nothing into the public files' cache while answering", async () => {
    const worker = await installed();
    const before = [...publicStore(worker).keys()];
    for (const path of ["/icon.svg", "/archive", "/api/v1/photos", "/"]) await worker.see(path);
    assert.deepEqual([...publicStore(worker).keys()], before);
  });

  it("leaves alone anything that is not a GET for this site's own address", async () => {
    const worker = await installed();
    for (const path of ["/icon.svg", `/api/v1/photos/${photo}/image/thumb?v=1`]) {
      assert.equal(worker.load(path, { method: "POST" }).answer, undefined);
      assert.equal(worker.load(path, { origin: "https://elsewhere.test" }).answer, undefined);
    }
  });
});

describe("registration", () => {
  it("registers /sw.js for the whole site, from the one small client file the public pages load", () => {
    const registration = readFileSync(join(root, "lib/register-service-worker.ts"), "utf8");
    assert.match(registration, /serviceWorker\.register\("\/sw\.js"\)/);
  });
});
