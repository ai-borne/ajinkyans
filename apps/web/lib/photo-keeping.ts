import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR, FAMILY_IMAGE_SECONDS, isDevicePhotoVariant, type PhotoImageVariant } from "@ajinkyans/core";

/** One picture about to be sent. Current: the address names the photograph's version of now, and this is that very file. */
export type SentPicture = { variant: PhotoImageVariant; current: boolean; uploaderId: string | null };

/** How long whoever is looking may keep a picture, as the headers that say so. */
export type PhotoKeeping = (picture: SentPicture) => Record<string, string>;

// A member. The browser's own cache keeps nothing, because no page can look into it or empty it. The app's
// store on the device (lib/device-photos.ts) is the only copy, and it takes only what is marked here.
// A picture at an old or invented version is never marked, so a wrong address can never fix a wrong file on the device.
export function memberKeeping(memberId: string): PhotoKeeping {
  return ({ variant, current, uploaderId }) => ({
    "Cache-Control": "private, no-store",
    ...(current && isDevicePhotoVariant(variant) ? { [DEVICE_PHOTO_FOR]: memberId, ...(uploaderId ? { [DEVICE_PHOTO_BY]: uploaderId } : {}) } : {}),
  });
}

// A family visitor: their browser's own cache, for an hour. At any other version the browser checks again every time.
export const familyKeeping: PhotoKeeping = ({ current }) => ({
  "Cache-Control": current ? `private, max-age=${FAMILY_IMAGE_SECONDS}, immutable` : "private, no-cache",
});
