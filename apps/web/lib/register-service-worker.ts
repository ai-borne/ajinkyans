/** Starts the website's service worker (public/sw.js), where the browser has them. An app has none, and nothing depends on it. */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}
