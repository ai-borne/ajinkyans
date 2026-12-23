import { PUBLIC_FACTS_CACHE_SECONDS } from "@ajinkyans/core";
import { SITE_ORIGIN } from "./site-origin.ts";
import type { Kept, SharedMemory } from "./timed-cache.ts";

// The one door to Cloudflare's cache, which every visitor to a data centre shares. Only these two facts go through it, and
// both are the same for everyone. Nothing about a photograph or a member may (lib/public-facts-boundary.test.ts).
export type PublicFact = "public-counts" | "vouching-enabled";

// Its own named cache, kept apart from the one pages and fetches use.
const NAME = "public-facts";

type Store = { match: (address: string) => Promise<Response | undefined>; put: (address: string, response: Response) => Promise<void> };

// Not there in a test, or on a host that is not Cloudflare. Then every worker keeps only its own memory.
async function open(): Promise<Store | null> {
  const { caches } = globalThis as { caches?: { open: (name: string) => Promise<Store> } };
  return caches ? caches.open(NAME) : null;
}

/** One fact's place in the shared cache. `parse` decides what counts as the fact, so a damaged entry is no answer. */
export function sharedFact<T>(name: PublicFact, parse: (value: unknown) => T | null): SharedMemory<T> {
  // Only a name for the entry. No page has this address.
  const address = `${SITE_ORIGIN}/${NAME}/${name}`;
  return {
    async read(): Promise<Kept<T> | null> {
      const found = (await (await (await open())?.match(address))?.json()) as Partial<Kept<unknown>> | null | undefined;
      const value = parse(found?.value);
      return value !== null && typeof found?.at === "number" ? { at: found.at, value } : null;
    },
    async write(kept) {
      await (await open())?.put(address, Response.json(kept, { headers: { "cache-control": `public, max-age=${PUBLIC_FACTS_CACHE_SECONDS}` } }));
    },
  };
}
