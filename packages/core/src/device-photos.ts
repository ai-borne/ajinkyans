import { photoIdPattern, photoVersionPattern, type PhotoImageVariant } from "./photo-image";

// The photographs a member has seen, kept on their own device so that each opens at once the next time (about 100 MB). The
// rules are here for the website and a later Android or iPhone app alike. The website's store is public/sw.js, which cannot
// import this file, so a test (apps/web/lib/service-worker-photos.test.ts) holds the two to the same numbers and names.

/** The copies a device may keep, and how many of each. The original is not one of them. */
export const DEVICE_PHOTO_LIMITS = { thumb: 1500, display: 150 } as const satisfies Partial<Record<PhotoImageVariant, number>>;
export type DevicePhotoVariant = keyof typeof DEVICE_PHOTO_LIMITS;

export const DEVICE_PHOTO_DAYS = 30;

/** How long a photograph the member has added, and that could not be sent yet, waits on their device before it is given up. */
export const UNSENT_PHOTO_DAYS = 7;

/** The server's mark on a photograph that may be kept: whose device it is for. Without it nothing is ever kept. */
export const DEVICE_PHOTO_FOR = "x-device-photo";
/** Who added the photograph, so that blocking them can forget everything of theirs. */
export const DEVICE_PHOTO_BY = "x-device-photo-by";

export function isDevicePhotoVariant(value: unknown): value is DevicePhotoVariant {
  return typeof value === "string" && Object.hasOwn(DEVICE_PHOTO_LIMITS, value);
}

export type DevicePhoto = { variant: DevicePhotoVariant; id: string; version: string };

const FOLDER = "device-photos";

/** The name a photograph is kept under: its size, id and version, never the address it came from, which may be signed. */
export function devicePhotoName({ variant, id, version }: DevicePhoto): string {
  return `/${FOLDER}/${variant}/${id}/${version}`;
}

export function readDevicePhotoName(name: string): DevicePhoto | null {
  const [start, folder, variant, id = "", version = "", ...more] = name.split("/");
  const whole = start === "" && folder === FOLDER && more.length === 0;
  return whole && isDevicePhotoVariant(variant) && photoIdPattern.test(id) && photoVersionPattern.test(version) ? { variant, id, version } : null;
}
