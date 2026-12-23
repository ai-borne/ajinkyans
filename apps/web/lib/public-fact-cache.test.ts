import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { PUBLIC_FACTS_CACHE_SECONDS } from "@ajinkyans/core";
import { sharedFact } from "./public-fact-cache.ts";
import { SITE_ORIGIN } from "./site-origin.ts";

// Cloudflare's cache, stood in for by a map of address to response.
const store = new Map<string, Response>();
const opened: string[] = [];
const parse = (value: unknown) => (typeof value === "boolean" ? value : null);
const fact = () => sharedFact("vouching-enabled", parse);

beforeEach(() => {
  store.clear();
  opened.length = 0;
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      open: async (name: string) => {
        opened.push(name);
        return {
          match: async (address: string) => store.get(address)?.clone(),
          put: async (address: string, response: Response) => void store.set(address, response),
        };
      },
    },
  });
});
afterEach(() => Reflect.deleteProperty(globalThis, "caches"));

describe("a public fact in Cloudflare's cache", () => {
  it("comes back as it went in, false included", async () => {
    await fact().write({ at: 5, value: false });
    assert.deepEqual(await fact().read(), { at: 5, value: false });
  });

  it("is kept apart from the pages' cache, under the site's own address, for no longer than the facts' window", async () => {
    await fact().write({ at: 5, value: true });
    const [[address, response]] = [...store] as [[string, Response]];
    assert.equal(new URL(address).origin, SITE_ORIGIN);
    assert.equal(response.headers.get("cache-control"), `public, max-age=${PUBLIC_FACTS_CACHE_SECONDS}`);
    assert.deepEqual(new Set(opened), new Set(["public-facts"]));
  });

  it("is nothing when it is missing, damaged, or not what the reader expects", async () => {
    assert.equal(await fact().read(), null);
    await fact().write({ at: 5, value: true });
    const address = [...store.keys()][0]!;
    for (const body of ["not json", "null", "{}", JSON.stringify({ at: "5", value: true }), JSON.stringify({ at: 5, value: "yes" })]) {
      store.set(address, new Response(body));
      assert.equal(await fact().read().catch(() => null), null, body);
    }
  });

  it("does nothing where there is no such cache, as in a test or on another host", async () => {
    Reflect.deleteProperty(globalThis, "caches");
    await fact().write({ at: 5, value: true });
    assert.equal(await fact().read(), null);
  });
});
