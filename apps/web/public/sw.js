// Ajinkyans service worker. It keeps two things, and nothing else:
//
//  1. The app's own public files (icons, fonts, manifest), so the install icon and the type load at once.
//  2. The thumbnails and screen-size copies of photographs a signed-in member has seen, so each opens at once the next time.
//     Only a copy the server marked for this very member, and only while a page has their store open (lib/device-photos.ts).
//     Pages wipe that store at sign-out. This file never makes one, so with none open nothing is kept.
//
// It NEVER keeps a page, a list, an outline, a name, an original or anything from a family link: they pass through untouched.
// lib/service-worker.test.ts and lib/service-worker-photos.test.ts run this exact file and try to make it break these rules.
//
// To change a file in the list below, raise VERSION: the new cache is filled and the old one is deleted.

const VERSION = "v3";
const CACHE = `ajinkyans-public-${VERSION}`;
const CACHE_PREFIX = "ajinkyans-";
const PUBLIC_FILES = [
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
  "/fonts/inter-latin.woff2",
];

// This file cannot import. These are packages/core/src/device-photos.ts and lib/device-photo(s-web|-stores).ts again, and a test compares them.
const PHOTO_CACHE_PREFIX = "ajinkyans-photos-";
const PHOTO_LOCK = "ajinkyans-photos";
const PHOTOS_OPENED = "device-photos-opened";
const PHOTO_FOR = "x-device-photo";
const PHOTO_BY = "x-device-photo-by";
const PHOTO_LIMITS = { thumb: 1500, display: 150 };
const PHOTO_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const PHOTO_KEPT_AT = "x-kept-at";
const PHOTO_PATH = /^\/api\/v1\/photos\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/image\/(thumb|display)$/;
const PHOTO_VERSION = /^[0-9]{1,24}$/;
// A picture on a page, or one a script reads to share it. Never an address somebody opens by itself.
const PHOTO_READERS = ["image", ""];
// How long a photograph that came before the page's script waits for that script to open the store.
const OPENING_MS = 10_000;

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([caches.open(CACHE).then((cache) => cache.addAll(PUBLIC_FILES)), self.skipWaiting()]));
});

self.addEventListener("activate", (event) => {
  const outdated = (key) => key.startsWith(CACHE_PREFIX) && key !== CACHE && !key.startsWith(PHOTO_CACHE_PREFIX);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter(outdated).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const name = photoName(request, url);
  if (name) event.respondWith(answerPhoto(event, name));
  // Only the exact files above. Every other address falls through to the network, untouched.
  else if (PUBLIC_FILES.includes(url.pathname)) event.respondWith(caches.match(request, { cacheName: CACHE }).then((hit) => hit || fetch(request)));
});

self.addEventListener("message", (event) => {
  if (event.data !== PHOTOS_OPENED) return;
  if (opening) opening.done();
  event.waitUntil(tidyPhotos());
});

// The name a photograph is kept under: size, id and version. Whatever else is in the address, a signature say, is left out.
function photoName(request, url) {
  const [, id, size] = PHOTO_PATH.exec(url.pathname) || [];
  const versions = url.searchParams.getAll("v");
  const asked = id && versions.length === 1 && PHOTO_VERSION.test(versions[0]);
  return asked && PHOTO_READERS.includes(request.destination) ? `/device-photos/${size}/${id}/${versions[0]}` : null;
}

const tooOld = (response) => !(Date.now() - Number(response.headers.get(PHOTO_KEPT_AT)) < PHOTO_MAX_AGE_MS);
const photoStores = async () => (await caches.keys()).filter((key) => key.startsWith(PHOTO_CACHE_PREFIX));

async function answerPhoto(event, name) {
  const kept = await keptPhoto(name).catch(() => null);
  if (kept) return kept;
  // "reload" goes past the browser's own cache, and replaces the year-long copies older versions of the app left there.
  const response = await fetch(event.request, { cache: "reload" });
  if (response.status === 401) event.waitUntil(wipePhotos());
  else if (response.status === 404) event.waitUntil(forgetPhoto(name));
  else if (response.status === 200 && response.headers.has(PHOTO_FOR)) event.waitUntil(keepPhoto(name, response.clone()).catch(() => undefined));
  return response;
}

// There are two stores only for the moment in which one member follows another. Nothing is shown from either.
async function keptPhoto(name) {
  const [cacheName, another] = await photoStores();
  if (!cacheName || another) return null;
  const response = await caches.match(name, { cacheName });
  return response && !tooOld(response) ? response : null;
}

// Safari asks for a page's first photographs twice over, and two saves of one at the same moment can leave it in the list twice.
const saving = new Set();
async function keepPhoto(name, response) {
  const store = PHOTO_CACHE_PREFIX + response.headers.get(PHOTO_FOR);
  const one = store + name;
  if (saving.has(one)) return;
  saving.add(one);
  await savePhoto(store, name, response).finally(() => saving.delete(one));
}

async function savePhoto(store, name, response) {
  const type = response.headers.get("content-type") || "";
  if (!type.startsWith("image/")) return;
  // Read to its end first, so a download that was cut short is never kept.
  const picture = await response.blob();
  const headers = {
    "cache-control": "private, no-store",
    "content-length": String(picture.size),
    "content-type": type,
    "x-content-type-options": "nosniff",
    [PHOTO_BY]: response.headers.get(PHOTO_BY) || "",
    [PHOTO_KEPT_AT]: String(Date.now()),
  };
  // The store is looked for and written to under one lock, so a photograph on its way cannot bring back one that was wiped.
  const put = () =>
    navigator.locks.request(PHOTO_LOCK, { mode: "shared" }, async () => {
      if (!(await caches.has(store))) return false;
      const cache = await caches.open(store);
      // Deleted first: Safari leaves a copy that is only written over at its old place in the line.
      await cache.delete(name);
      await cache.put(name, new Response(picture, { headers }));
      return true;
    });
  if (!(await put())) {
    await storeOpened();
    if (!(await put())) return;
  }
  await tidyPhotos();
}

// A page's pictures arrive before its script has run. They wait here, together, until it says that the store is open.
let opening = null;
function storeOpened() {
  if (!opening) {
    let done;
    const told = new Promise((resolve) => (done = resolve));
    opening = { told, done };
    const timer = setTimeout(done, OPENING_MS);
    told.then(() => {
      clearTimeout(timer);
      opening = null;
    });
  }
  return opening.told;
}

// The server says that this photograph is not there: no size or version of it stays.
function forgetPhoto(name) {
  const [, , , gone] = name.split("/");
  const forget = async () => {
    for (const store of await photoStores()) {
      const cache = await caches.open(store);
      const copies = (await cache.keys()).filter(({ url }) => new URL(url).pathname.split("/")[3] === gone);
      await Promise.all(copies.map(({ url }) => cache.delete(url)));
    }
  };
  return navigator.locks.request(PHOTO_LOCK, forget).catch(() => undefined);
}

const wipePhotos = () =>
  navigator.locks.request(PHOTO_LOCK, async () => Promise.all((await photoStores()).map((store) => caches.delete(store)))).catch(() => undefined);

// Holds the limits. One round answers for every photograph kept while it waits its turn, so a screenful costs one.
let tidying = null;
function tidyPhotos() {
  tidying ??= navigator.locks
    .request(PHOTO_LOCK, async () => {
      tidying = null;
      for (const store of await photoStores()) await tidyStore(await caches.open(store));
    })
    .catch(() => (tidying = null));
  return tidying;
}

// A cache lists its names oldest first.
async function tidyStore(cache) {
  const count = { thumb: 0, display: 0 };
  const newest = new Map();
  const kept = [];
  for (const { url } of (await cache.keys()).reverse()) {
    const [, , size, id] = new URL(url).pathname.split("/");
    const newer = newest.get(size + id);
    // The same name twice is one photograph, not an outdated copy of it: deleting by name would delete it altogether.
    if (newer === url) continue;
    const replaced = newer !== undefined;
    if (!replaced) newest.set(size + id, url);
    if (replaced || ++count[size] > PHOTO_LIMITS[size]) await cache.delete(url);
    else kept.push(url);
  }
  for (const url of kept.reverse()) {
    const response = await cache.match(url);
    if (response && !tooOld(response)) return;
    await cache.delete(url);
  }
}
