/**
 * The browser caches that hold the photographs kept on this device, one named for each member, and wiping them. It stands apart
 * from lib/device-photos.ts, which needs the shared core package, because the home page wipes too and must stay light. Members'
 * screens use lib/device-photos.ts.
 */

/** What public/sw.js has to call the same thing. lib/service-worker-photos.test.ts checks that it does. */
export const DEVICE_PHOTO_CACHES = "ajinkyans-photos-";
export const DEVICE_PHOTO_LOCK = "ajinkyans-photos";

export type StoreBrowser = {
  caches: CacheStorage;
  // Held by whoever changes the store, page or worker, so a photograph on its way cannot land in a store being wiped.
  locks: LockManager;
};

export function photoStores({ caches, locks }: StoreBrowser) {
  // A browser may refuse storage at any moment. The app works without it, so a refusal is never passed on.
  const change = async (work: () => Promise<unknown>): Promise<void> => {
    try {
      await locks.request(DEVICE_PHOTO_LOCK, work);
    } catch {
      // Whatever is left is counted again by used(), so Settings never says it is gone when it is not.
    }
  };
  // Looking takes its turn too: opening a cache makes it, so a look during a wipe would bring an empty store back.
  const look = async <T>(work: () => Promise<T>): Promise<T> => await locks.request(DEVICE_PHOTO_LOCK, { mode: "shared" }, work);
  const names = async () => (await caches.keys()).filter((name) => name.startsWith(DEVICE_PHOTO_CACHES));
  const remove = async (but?: string) => Promise.all((await names()).filter((name) => name !== but).map((name) => caches.delete(name)));
  return { change, look, names, remove, wipe: () => change(() => remove()) };
}

/** This browser's own storage, or null where it has none (or on the server, which never has). */
export function storeBrowser(): StoreBrowser | null {
  if (typeof window === "undefined" || !("caches" in window) || !navigator.locks || !("serviceWorker" in navigator)) return null;
  return { caches: window.caches, locks: navigator.locks };
}

/** Wipes every photograph kept on this device, whoever they were kept for. */
export async function wipeDevicePhotos(): Promise<void> {
  const browser = storeBrowser();
  if (browser) await photoStores(browser).wipe();
}
