import { DEVICE_PHOTO_BY, readDevicePhotoName, type DevicePhoto } from "@ajinkyans/core";
import { DEVICE_PHOTO_CACHES, photoStores, storeBrowser, type StoreBrowser } from "./device-photo-stores";
import { deviceStorage } from "./theme";

/**
 * The photographs kept on this device, so that one seen before opens at once. This is the one way the app reaches them: the
 * web version is here, and an Android or iPhone app adds its own behind the same DevicePhotos shape. On the web the service
 * worker (public/sw.js) puts them in and shows them; a page opens the store for its member, forgets photographs, and wipes it.
 *
 * The store is one browser cache, named for the member. The service worker never makes it: if there is none, because nobody is
 * signed in or the switch is off, nothing is kept. So wiping is deleting the cache, and works with no worker running.
 */
export type DevicePhotos = {
  /** False where the browser cannot do this at all. Every other call then does nothing. */
  supported: boolean;
  /** The member's switch, which belongs to the device: signing out does not change it. */
  isOn: () => boolean;
  turnOn: (memberId: string) => Promise<void>;
  turnOff: () => Promise<void>;
  /** Opens the store for a signed-in member, if the switch is on. Whatever another member left goes first. */
  openFor: (memberId: string) => Promise<void>;
  forget: (photoId: string) => Promise<void>;
  forgetAllBy: (uploaderId: string) => Promise<void>;
  used: () => Promise<KeptPhotos>;
  wipe: () => Promise<void>;
};
/** A photograph kept in both sizes is one photograph. */
export type KeptPhotos = { photographs: number; bytes: number };

/** The message to public/sw.js that a store is open. lib/service-worker-photos.test.ts checks that it knows it. */
export const DEVICE_PHOTOS_OPENED = "device-photos-opened";

export const DEVICE_PHOTOS_SETTING = "ajinkyans-device-photos";
const OFF = "off";

const nothing: KeptPhotos = { photographs: 0, bytes: 0 };
const doNothing = async () => undefined;

export const noDevicePhotos: DevicePhotos = {
  supported: false,
  isOn: () => false,
  turnOn: doNothing,
  turnOff: doNothing,
  openFor: doNothing,
  forget: doNothing,
  forgetAllBy: doNothing,
  used: async () => nothing,
  wipe: doNothing,
};

/** What the web version needs from the browser, handed in so it can be tested without one. */
export type DeviceBrowser = StoreBrowser & {
  settings: Storage | null;
  // Tells the service worker that a store is open, for the photographs that came before it was.
  announce: () => void;
};

type Kept = { photo: DevicePhoto; headers: () => Promise<Headers | undefined>; remove: () => Promise<unknown> };

// How many kept photographs are looked into at once: each one looked into may be read from the disk.
const AT_ONCE = 50;
async function each(kept: readonly Kept[], look: (one: Kept) => Promise<unknown>): Promise<void> {
  for (let from = 0; from < kept.length; from += AT_ONCE) await Promise.all(kept.slice(from, from + AT_ONCE).map(look));
}

export function webDevicePhotos({ caches, locks, settings, announce }: DeviceBrowser): DevicePhotos {
  const { change, look, names, remove, wipe } = photoStores({ caches, locks });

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
  function save(on: boolean): void {
    try {
      if (on) settings?.removeItem(DEVICE_PHOTOS_SETTING);
      else settings?.setItem(DEVICE_PHOTOS_SETTING, OFF);
    } catch {
      // isOn() goes on saying what is really saved.
    }
  }

  async function openFor(memberId: string): Promise<void> {
    if (!isOn()) return wipe();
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
      save(true);
      await openFor(memberId);
    },
    turnOff: async () => {
      save(false);
      await wipe();
    },
    openFor,
    forget: (photoId) => change(async () => each((await everyKept()).filter(({ photo }) => photo.id === photoId), (one) => one.remove())),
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
    wipe,
  };
}

/** The web version, for the browser it runs in, or the one that does nothing where the browser has no such storage. */
export function devicePhotos(): DevicePhotos {
  const browser = storeBrowser();
  if (!browser) return noDevicePhotos;
  return webDevicePhotos({
    ...browser,
    settings: deviceStorage(),
    announce: () => navigator.serviceWorker.controller?.postMessage(DEVICE_PHOTOS_OPENED),
  });
}
