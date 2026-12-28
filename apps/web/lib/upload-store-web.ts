import { UNSENT_PHOTO_DAYS, type PhotoCopies } from "@ajinkyans/core";
import { withinSignOutWait } from "./sign-out-wait";
import { UNSENT_LOCK, inTurn } from "./unsent-database";
import { clearUnsent, unsentBrowser, type Change, type UnsentBrowser } from "./unsent-records";
import type { UnsentPhoto, UploadStore } from "./upload-store";

// The website's version of UploadStore (lib/upload-store.ts). A page holds a lock for each photograph it is sending. The browser lets
// go of them when the page is closed, however that happens, so the next page to open knows which photographs nobody is sending.
//
// The pictures are written down as plain bytes: Safari may refuse to store a picture as it is.

const OWNER = "member";
const JPEG = "image/jpeg";
const MAX_AGE_MS = UNSENT_PHOTO_DAYS * 24 * 60 * 60 * 1000;

type Kept = Omit<UnsentPhoto, "thumb"> & { thumb: ArrayBuffer; keptAt: number };
type Large = { master: ArrayBuffer; display: ArrayBuffer };
type Holding = { release: () => void; released: Promise<unknown> };

const jpeg = (bytes: ArrayBuffer) => new Blob([bytes], { type: JPEG });
const gone = (key: string): Change[] => [{ shelf: "photographs", key }, { shelf: "copies", key }];

export function webUploadStore({ records, locks, now }: UnsentBrowser & { now: () => number }): UploadStore {
  const held = new Map<string, Holding>();

  // A browser may refuse storage at any moment. The app works without it, so a refusal is never passed on.
  async function change<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
    try {
      return await inTurn(locks, work);
    } catch {
      return otherwise;
    }
  }

  /** Makes this page the one that sends a photograph. False if a page already is, this one included. */
  function hold(id: string): Promise<boolean> {
    if (held.has(id)) return Promise.resolve(false);
    return new Promise((resolve) => {
      const released = locks
        .request(`${UNSENT_LOCK}-${id}`, { ifAvailable: true }, (lock) => {
          if (!lock) return resolve(false);
          return new Promise<void>((release) => {
            // `released` is set by the time anyone can ask for it: this runs only once the browser has answered.
            held.set(id, { release, released });
            resolve(true);
          });
        })
        .catch(() => resolve(false));
    });
  }
  async function release(ids: Iterable<string>): Promise<void> {
    await Promise.all(
      [...ids].map((id) => {
        const holding = held.get(id);
        held.delete(id);
        holding?.release();
        return holding?.released;
      }),
    );
  }

  async function clear(): Promise<void> {
    await release(held.keys());
    try {
      await clearUnsent({ records, locks });
    } catch {
      // What could not be deleted is never sent: the next member to open the store removes it first.
    }
  }

  return {
    openFor: (memberId) =>
      change(async () => {
        const kept = await records.readAll<Kept>("photographs");
        const stays = (photo: Kept) => photo.memberId === memberId && now() - photo.keptAt < MAX_AGE_MS;
        await records.write([{ shelf: "owner", key: OWNER, value: memberId }, ...kept.filter((photo) => !stays(photo)).flatMap(({ id }) => gone(id))]);
        const ours: UnsentPhoto[] = [];
        for (const { keptAt: _keptAt, thumb, ...photo } of kept.filter(stays).sort((a, b) => a.keptAt - b.keptAt)) {
          if (await hold(photo.id)) ours.push({ ...photo, thumb: jpeg(thumb) });
        }
        return ours;
      }, []),

    keep: ({ thumb: _thumb, ...photo }, copies) =>
      change(async () => {
        const [thumb, master, display] = await Promise.all([copies.thumb, copies.master, copies.display].map((copy) => copy.arrayBuffer()));
        if ((await records.read<string>("owner", OWNER)) !== photo.memberId) return false;
        if (!held.has(photo.id) && !(await hold(photo.id))) return false;
        const before = await records.read<Kept>("photographs", photo.id);
        await records.write([
          { shelf: "photographs", key: photo.id, value: { ...photo, thumb, keptAt: before?.keptAt ?? now() } },
          { shelf: "copies", key: photo.id, value: { master, display } },
        ]);
        return true;
      }, false),

    reword: ({ id, details, post }) =>
      change(async () => {
        const kept = await records.read<Kept>("photographs", id);
        if (kept) await records.write([{ shelf: "photographs", key: id, value: { ...kept, details, post } }]);
      }, undefined),

    copies: (id) =>
      change<PhotoCopies<Blob> | null>(async () => {
        const [small, large] = await Promise.all([records.read<Kept>("photographs", id), records.read<Large>("copies", id)]);
        return small && large ? { master: jpeg(large.master), display: jpeg(large.display), thumb: jpeg(small.thumb) } : null;
      }, null),

    count: () => withinSignOutWait(change(async () => (await records.readAll<Kept>("photographs")).length, 0), 0),

    forget: async (id) => {
      await change(() => records.write(gone(id)), undefined);
      await release([id]);
    },

    letGo: () => change(() => release(held.keys()), undefined),
    clear,
    clearOnSignOut: () => withinSignOutWait(clear(), undefined),
  };
}

let store: UploadStore | null = null;

/** For the browser this runs in, or null where it has no such storage. One for the page, which knows what that page is sending. */
export function browserUploadStore(): UploadStore | null {
  const browser = store ? null : unsentBrowser();
  if (browser) store = webUploadStore({ ...browser, now: Date.now });
  return store;
}
