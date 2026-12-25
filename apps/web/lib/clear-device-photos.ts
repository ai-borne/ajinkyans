import { photoStores, storeBrowser } from "./device-photo-stores";
import type { DevicePhotos } from "./device-photos";

// The one part of DevicePhotos (lib/device-photos.ts) that a page for somebody signed out needs. It stands alone because those pages
// must stay light, and the rest needs the shared core package. An app has only one bundle, and hands on its own clear() here.
export const clearDevicePhotos: DevicePhotos["clear"] = async () => {
  const browser = storeBrowser();
  if (browser) await photoStores(browser).clear();
};
