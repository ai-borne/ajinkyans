import { DEVICE_PHOTO_BY, DEVICE_PHOTO_DAYS, devicePhotoName, photoImagePath, readDevicePhotoName, type DevicePhoto } from "@ajinkyans/core";
import { DEVICE_PHOTO_CACHES, photoStores, storeBrowser, type StoreBrowser } from "./device-photo-stores";
import type { DevicePhotos, KeptPhotos } from "./device-photos";
import { withinSignOutWait } from "./sign-out-wait";
import { deviceStorage } from "./theme";

/**
 * The website's version of DevicePhotos (lib/device-photos.ts). The service worker (public/sw.js) puts the photographs in and shows
 * them; a page opens the store for its member, forgets photographs, and clears it.
 *
 * The store is one browser cache, named for the member. The service worker never makes it: if there is none, because nobody is
 * signed in or the switch is off, nothing is kept. So clearing is deleting the cache, and works with no worker running.
 */

/** The message to public/sw.js that a store is open. lib/service-worker-photos.test.ts checks that it knows it. */
export const DEVICE_PHOTOS_OPENED = "device-photos-opened";
/** Where the worker writes down when it kept a copy. The same test checks this too. */
export const DEVICE_PHOTO_KEPT_AT = "x-kept-at";

export const DEVICE_PHOTOS_SETTING = "ajinkyans-device-photos";
const OFF = "off";
const DAY_MS = 24 * 60 * 60 * 1000;

const nothing: KeptPhotos = { photographs: 0, bytes: 0 };

/** What this needs from the browser, handed in so it can be tested without one. */
export type DeviceBrowser = StoreBrowser & {
  settings: Storage | null;
  // Tells the service worker that a store is open, for the photographs that came before it was.
  announce: () => void;
  // Asks for a picture as the page does, so that the service worker sees it.
  load: (address: string) => Promise<Response>;
  now: () => number;
};

type Kept = { photo: DevicePhoto; headers: () => Promise<Headers | undefined>; remove: () => Promise<unknown> };

// How many kept photographs are looked into at once: each one looked into may be read from the disk.
const AT_ONCE = 50;
async function each(kept: readonly Kept[], look: (one: Kept) => Promise<unknown>): Promise<void> {
  for (let from = 0; from < kept.length; from += AT_ONCE) await Promise.all(kept.slice(from, from + AT_ONCE).map(look));
}

export function webDevicePhotos({ caches, locks, settings, announce, load, now }: DeviceBrowser): DevicePhotos {
  const { change, look, names, remove, clear } = photoStores({ caches, locks });

  async function everyKept(): Promise<Kept[]> {
    const inStores = await Promise.all(
      (await names()).map(async (name) => {
        const store = await caches.open(name);
        return (await store.keys()).flatMap(({ url }) => {
          const photo = readDevicePhotoName(new URL(url).pathname);
          return photo ? [{ photo, headers: async () => (await store.match(url))?.headers, remove: () => store.delete(url) }] : [];
        });
      }),
    );
    return inStores.flat();
  }

  function isOn(): boolean {
    try {
      return settings?.getItem(DEVICE_PHOTOS_SETTING) !== OFF;
    } catch {
      return true;
    }
  }
  function saveSwitch(on: boolean): void {
    try {
      if (on) settings?.removeItem(DEVICE_PHOTOS_SETTING);
      else settings?.setItem(DEVICE_PHOTOS_SETTING, OFF);
    } catch {
      // isOn() goes on saying what is really saved.
    }
  }

  async function openFor(memberId: string): Promise<void> {
    if (!isOn()) return clear();
    const own = DEVICE_PHOTO_CACHES + memberId;
    await change(async () => {
      await remove(own);
      await caches.open(own);
    });
    announce();
  }

  return {
    supported: true,
    isOn,
    turnOn: async (memberId) => {
      saveSwitch(true);
      await openFor(memberId);
    },
    turnOff: async () => {
      saveSwitch(false);
      await clear();
    },
    openFor,
    // The worker keeps whatever a page is sent, so asking is all there is to do.
    save: async ({ id, variant, version }) => {
      try {
        await (await load(photoImagePath(id, variant, version))).arrayBuffer();
      } catch {
        // Offline. It is kept the next time it is seen.
      }
    },
    get: async (photo) => {
      try {
        return await look(async () => {
          const [cacheName] = await names();
          const kept = cacheName ? await caches.match(devicePhotoName(photo), { cacheName }) : undefined;
          return kept && now() - Number(kept.headers.get(DEVICE_PHOTO_KEPT_AT)) < DEVICE_PHOTO_DAYS * DAY_MS ? await kept.blob() : null;
        });
      } catch {
        return null;
      }
    },
    ids: async () => {
      try {
        // A cache lists its names oldest first.
        return [...new Set((await look(everyKept)).reverse().map(({ photo }) => photo.id))];
      } catch {
        return [];
      }
    },
    forget: (...photoIds) => change(async () => each((await everyKept()).filter(({ photo }) => photoIds.includes(photo.id)), (one) => one.remove())),
    forgetAllBy: (uploaderId) =>
      change(async () => each(await everyKept(), async (one) => ((await one.headers())?.get(DEVICE_PHOTO_BY) === uploaderId ? one.remove() : undefined))),
    used: async () => {
      try {
        return await look(async () => {
          const kept = await everyKept();
          let bytes = 0;
          await each(kept, async (one) => {
            const headers = await one.headers();
            bytes += Number(headers?.get("content-length") ?? 0);
          });
          return { photographs: new Set(kept.map(({ photo }) => photo.id)).size, bytes };
        });
      } catch {
        return nothing;
      }
    },
    clear,
    clearOnSignOut: () => withinSignOutWait(clear(), undefined),
  };
}

/** For the browser this runs in, or null where it has no such storage. */
export function browserDevicePhotos(): DevicePhotos | null {
  const browser = storeBrowser();
  if (!browser) return null;
  return webDevicePhotos({
    ...browser,
    settings: deviceStorage(),
    announce: () => navigator.serviceWorker.controller?.postMessage(DEVICE_PHOTOS_OPENED),
    load: (address) => fetch(address),
    now: Date.now,
  });
}
