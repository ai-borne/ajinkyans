import { MASTER_MAX_EDGE, MASTER_MAX_PIXELS, MAX_COPY_BYTES } from "./constants";
import { derivedSizes, type Size } from "./image-sizes";
import { cleanJpeg } from "./jpeg";
import { PHOTO_IMAGE_VARIANTS, type PhotoImageVariant } from "./photo-image";

// One photograph's three files, under the names they are sent, stored and served by.
export type PhotoCopies<File> = Record<PhotoImageVariant, File>;

export type CheckedCopies =
  | ({ ok: true; copies: PhotoCopies<Uint8Array> } & Size)
  // Too many bytes, not a plain JPEG, or a size that is not allowed or does not follow from the master's.
  | { ok: false; reason: "bytes" | "type" | "size" };

const same = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

// The server's check of what a phone sent. A phone can send anything, so nothing it says about the files is believed: the
// type and the size are read from each file's own bytes, and only the cleaned bytes this returns may be stored. It never
// decodes a picture, so it cannot tell whether the three show the same thing: the photo check has to look at every one.
export function checkPhotoCopies(sent: PhotoCopies<Uint8Array>): CheckedCopies {
  if (PHOTO_IMAGE_VARIANTS.some((name) => sent[name].byteLength > MAX_COPY_BYTES[name])) return { ok: false, reason: "bytes" };
  const master = cleanJpeg(sent.master);
  const display = cleanJpeg(sent.display);
  const thumb = cleanJpeg(sent.thumb);
  if (!master || !display || !thumb) return { ok: false, reason: "type" };
  const { width, height } = master;
  const allowed = Math.max(width, height) <= MASTER_MAX_EDGE && width * height <= MASTER_MAX_PIXELS;
  const wanted = derivedSizes(master);
  if (!allowed || !same(display, wanted.display) || !same(thumb, wanted.thumb)) return { ok: false, reason: "size" };
  return { ok: true, copies: { master: master.bytes, display: display.bytes, thumb: thumb.bytes }, width, height };
}
