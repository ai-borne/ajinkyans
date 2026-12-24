import type { PhotoLayout } from "./photo-layout";
import { browserLayoutStore } from "./photo-layout-cookie";

/**
 * Where the Grid or Single choice is kept between visits. This is the one way the app reaches it: the website's version is in
 * lib/photo-layout-cookie.ts, and an Android or iPhone app adds its own, on the phone, behind the same shape. Every version has to
 * pass screen-test/photo-layout-contract.ts.
 */
export type PhotoLayoutStore = {
  /** For the very first screen: on the website the server asks, and in an app the app itself, before it draws. */
  read: () => Promise<PhotoLayout>;
  /** Has written by the time it returns. */
  write: (layout: PhotoLayout) => Promise<void>;
};

/** The store of the device this runs on. The one line an app changes. */
export const photoLayoutStore = (): PhotoLayoutStore => browserLayoutStore();
