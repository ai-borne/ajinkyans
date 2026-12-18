// Ajinkyans service worker. It keeps a copy of the app's own public files (icons, fonts, manifest) so the install
// icon and the type load at once. It NEVER keeps a page, a photograph or an API answer: members' content stays off
// a shared or lost phone. lib/service-worker.test.ts runs this exact file and tries to make it break that rule.
//
// To change a file in the list below, raise VERSION: the new cache is filled and the old one is deleted.
// Nothing is stored while answering a request. The cache is filled once, on install, from the list and nothing else.

const VERSION = "v2";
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
  "/fonts/source-serif-4-latin.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PUBLIC_FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)))),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Only the exact files above. Every page, photograph and API address falls through to the network, untouched.
  if (!PUBLIC_FILES.includes(url.pathname)) return;
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
