import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";
import { PRIVATE_PREFIXES } from "./private-paths.ts";

// Runs the real public/sw.js, unchanged, in a sandbox with an in-memory cache, and tries to make it keep or serve
// something private. What matters most is what it must NEVER do: hold a member page, a photograph or an API answer.

const root = join(import.meta.dirname, "..");
const script = readFileSync(join(root, "public/sw.js"), "utf8");
const ORIGIN = "https://ajinkyans.test";

type Handler = (event: Record<string, unknown>) => void;

function load() {
  const handlers = new Map<string, Handler>();
  const stores = new Map<string, Map<string, string>>();
  const puts: string[] = [];
  const network: string[] = [];
  const cacheFor = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name) as Map<string, string>;
    return {
      addAll: async (urls: string[]) => urls.forEach((url) => store.set(new URL(url, ORIGIN).pathname, `cached:${url}`)),
      put: async (request: { url: string }) => void puts.push(new URL(request.url).pathname),
      match: async (request: { url: string }) => store.get(new URL(request.url).pathname),
    };
  };
  const context = vm.createContext({
    URL,
    Promise,
    self: { location: { origin: ORIGIN }, addEventListener: (type: string, handler: Handler) => handlers.set(type, handler), skipWaiting: () => undefined },
    caches: {
      open: async (name: string) => cacheFor(name),
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
      match: async (request: { url: string }) => {
        for (const store of stores.values()) {
          const hit = store.get(new URL(request.url).pathname);
          if (hit) return hit;
        }
        return undefined;
      },
    },
    fetch: async (request: { url: string }) => {
      network.push(new URL(request.url).pathname);
      return `network:${request.url}`;
    },
  });
  vm.runInContext(script, context);
  const read = <T>(name: string): T => vm.runInContext(name, context) as T;
  const run = async (type: string, event: Record<string, unknown> = {}) => {
    let waiting: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({ ...event, waitUntil: (promise: Promise<unknown>) => (waiting = promise) });
    await waiting;
  };
  const fetched = async (path: string, init: { method?: string; origin?: string } = {}) => {
    let answer: Promise<unknown> | undefined;
    const request = { url: `${init.origin ?? ORIGIN}${path}`, method: init.method ?? "GET", headers: new Map<string, string>() };
    handlers.get("fetch")?.({ request, respondWith: (promise: Promise<unknown>) => (answer = promise) });
    return answer === undefined ? "not handled" : await answer;
  };
  return { read, run, fetched, stores, puts, network, handlers };
}

const files = () => load().read<string[]>("PUBLIC_FILES");
const cacheName = () => load().read<string>("CACHE");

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
  it("stores exactly that list in one cache, named with a version", async () => {
    const worker = load();
    await worker.run("install");
    assert.match(worker.read<string>("CACHE"), /^ajinkyans-public-v\d+$/);
    const stored = worker.stores.get(worker.read<string>("CACHE")) as Map<string, string>;
    assert.deepEqual([...stored.keys()].sort(), [...worker.read<string[]>("PUBLIC_FILES")].sort());
    assert.equal(worker.stores.size, 1);
  });

  it("is versioned: the version is part of the cache's name, so changing it starts a fresh cache", () => {
    assert.match(cacheName(), new RegExp(`${load().read<string>("VERSION")}$`));
  });
});

describe("activating", () => {
  it("deletes every older cache of this app, including the old shell cache, and keeps the current one", async () => {
    const worker = load();
    await worker.run("install");
    worker.stores.set("ajinkyans-shell-v1", new Map());
    worker.stores.set("ajinkyans-public-v0", new Map());
    await worker.run("activate");
    assert.deepEqual([...worker.stores.keys()], [worker.read<string>("CACHE")]);
  });
});

describe("answering a request", () => {
  it("serves each public file from the cache, and goes to the network for it when it is not there", async () => {
    const worker = load();
    await worker.run("install");
    assert.equal(await worker.fetched("/icon-192.png"), "cached:/icon-192.png");
    (worker.stores.get(worker.read<string>("CACHE")) as Map<string, string>).delete("/icon-192.png");
    assert.equal(await worker.fetched("/icon-192.png"), `network:${ORIGIN}/icon-192.png`);
  });

  it("never answers for a member page, a photograph, an API address, the landing page or the sign-in page", async () => {
    const worker = load();
    await worker.run("install");
    const paths = ["/", "/login", ...PRIVATE_PREFIXES.flatMap((prefix) => [prefix, `${prefix}/anything`])];
    paths.push("/photo/0b0e8b2c/image", "/api/v1/photos/0b0e8b2c/image/display", "/g/family-token", "/archive?year=1998");
    paths.push("/s/family-token", "/shared", "/api/v1/shared/photos", "/api/v1/shared/photos/0b0e8b2c/image/display");
    for (const path of paths) assert.equal(await worker.fetched(path), "not handled", `${path} was answered by the service worker`);
    assert.deepEqual(worker.network, [], "nothing should have been fetched on the page's behalf");
  });

  it("does not serve a member's page even if something put it in the cache by another route", async () => {
    const worker = load();
    await worker.run("install");
    (worker.stores.get(worker.read<string>("CACHE")) as Map<string, string>).set("/photo/abc", "a member's photograph");
    assert.equal(await worker.fetched("/photo/abc"), "not handled");
  });

  it("never writes a response into the cache while answering, so nothing a visitor sees can end up kept", async () => {
    const worker = load();
    await worker.run("install");
    for (const path of ["/icon.svg", "/archive", "/api/v1/photos", "/"]) await worker.fetched(path);
    assert.deepEqual(worker.puts, []);
    assert.doesNotMatch(script, /\.put\(|\.add\(/);
  });

  it("leaves alone anything that is not a GET for this site's own address", async () => {
    const worker = load();
    await worker.run("install");
    assert.equal(await worker.fetched("/icon.svg", { method: "POST" }), "not handled");
    assert.equal(await worker.fetched("/icon.svg", { origin: "https://elsewhere.test" }), "not handled");
  });
});

describe("registration", () => {
  it("registers /sw.js for the whole site, from the one small client file the public pages load", () => {
    const registration = readFileSync(join(root, "components/service-worker.tsx"), "utf8");
    assert.match(registration, /serviceWorker\.register\("\/sw\.js"\)/);
  });
});
