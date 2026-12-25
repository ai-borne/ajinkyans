import type { DeviceRecords, Shelf } from "@/lib/unsent-records";
import type { UploadStore } from "@/lib/upload-store";
import { webUploadStore } from "@/lib/upload-store-web";

// A made-up phone for the photographs still to be sent: records that last while pages come and go, and locks that a page loses when
// it is closed. The store on it is the website's real one, so a hook test that resumes an upload runs what a member's phone runs.

type Held = { name: string; page: object };

export function fakeUnsentDevice() {
  const shelves = new Map<Shelf, Map<string, unknown>>();
  const shelf = (name: Shelf) => shelves.get(name) ?? shelves.set(name, new Map()).get(name)!;
  const clock = { now: Date.UTC(2026, 11, 25) };
  let trouble: "refuses" | "hangs" | null = null;
  const held = new Set<Held>();
  const queue: { name: string; page: object; begin: () => void }[] = [];
  const pages = new Map<UploadStore, object>();

  const answer = async <T>(give: () => T): Promise<T> => {
    if (trouble === "refuses") throw new DOMException("no", "UnknownError");
    if (trouble === "hangs") return new Promise<T>(() => undefined);
    return give();
  };
  const records: DeviceRecords = {
    read: (from, key) => answer(() => structuredClone(shelf(from).get(key)) as never),
    readAll: (from) => answer(() => structuredClone([...shelf(from).values()]) as never),
    write: (changes) =>
      answer(() => {
        for (const { shelf: on, key, value } of changes) {
          if (value === undefined) shelf(on).delete(key);
          else shelf(on).set(key, structuredClone(value));
        }
      }),
    destroy: () => answer(() => shelves.clear()),
  };

  const isHeld = (name: string) => [...held].some((lock) => lock.name === name);
  function next() {
    for (const waiting of [...queue]) {
      if (isHeld(waiting.name) || !queue.includes(waiting)) continue;
      queue.splice(queue.indexOf(waiting), 1);
      waiting.begin();
    }
  }
  const locksOf = (page: object) => ({
    request: (name: string, ...rest: unknown[]) => {
      const work = rest.at(-1) as (lock: unknown) => unknown;
      const { ifAvailable = false } = rest.length > 1 ? (rest[0] as LockOptions) : {};
      return new Promise((resolve, reject) => {
        const begin = () => {
          const lock = { name, page };
          held.add(lock);
          Promise.resolve(lock)
            .then(work)
            .then(resolve, reject)
            .finally(() => {
              held.delete(lock);
              next();
            });
        };
        if (!isHeld(name)) begin();
        else if (ifAvailable) Promise.resolve(null).then(work).then(resolve, reject);
        else queue.push({ name, page, begin });
      });
    },
  });

  return {
    open: () => {
      const page = {};
      const store = webUploadStore({ records, locks: locksOf(page) as unknown as LockManager, now: () => clock.now });
      pages.set(store, page);
      return store;
    },
    close: (store: UploadStore) => {
      const page = pages.get(store);
      for (const lock of [...held]) if (lock.page === page) held.delete(lock);
      next();
    },
    pass: (ms: number) => void (clock.now += ms),
    refuse: () => void (trouble = "refuses"),
    hang: () => void (trouble = "hangs"),
    /** Everything written on the device, to look for what must not be there. */
    written: () => [...shelves.values()].flatMap((kept) => [...kept.values()]),
  };
}
