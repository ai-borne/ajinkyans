import { HeicFailure } from "./heic-failure";
import type { OpenPicture } from "./photo-resizer";

/**
 * Opens a HEIC, the kind of photograph an iPhone takes, where the browser cannot: upright, with the colours it was taken in. It throws a
 * HeicFailure when it does not. One photograph is opened at a time (lib/photo-resizer.ts).
 */
export type HeicDecoder = (file: Blob) => Promise<OpenPicture>;

/**
 * The decoder of the device this runs on. The one thing an app changes: Android and iPhones have a decoder of their own. The website's is
 * lib/heic-web-parts.ts. It is big, so it is fetched only when a photograph needs it.
 */
export const deviceHeicDecoder: HeicDecoder = async (file) => {
  const web = await import("./heic-web-parts").catch(() => {
    throw new HeicFailure("notLoaded");
  });
  return web.decodeHeic(file);
};
