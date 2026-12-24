import { DERIVED_JPEG_QUALITY, MASTER_JPEG_QUALITY, THUMB_QUALITIES, THUMB_TARGET_BYTES, dimensionsAllowed, outputSizes, type Size } from "@ajinkyans/core";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon";
import { orientPixels, type Orientation } from "./image-orientation";
import type { MasterFormat } from "./r2";

// Decodes and remakes stored photographs for the repair commands in scripts/, on a computer. The app never imports this: an
// upload's copies are made on the member's own device (lib/photo-resizer.ts), because decoding does not fit a Worker.

export type EncodedPhoto = {
  // In the format it was stored in: a JPEG, or a lossless WebP for a photograph saved before the JPEG master.
  master: Uint8Array;
  display: Uint8Array;
  thumb: Uint8Array;
  // The master's size. The other copies' sizes follow from it (see variantSize).
  width: number;
  height: number;
};

function resized(source: PhotonImage, size: Size): PhotonImage {
  return resize(source, size.width, size.height, SamplingFilter.Lanczos3);
}

// The best quality that is light enough for a grid, or the lightest there is.
function thumbnailJpeg(image: PhotonImage): Uint8Array {
  let jpeg = new Uint8Array();
  for (const quality of THUMB_QUALITIES) {
    jpeg = new Uint8Array(image.get_bytes_jpeg(quality));
    if (jpeg.byteLength <= THUMB_TARGET_BYTES) break;
  }
  return jpeg;
}

type DerivedCopies = { display: Uint8Array; thumb: Uint8Array };

// The display JPEG, and the thumbnail cut from the display picture, which is cheaper than cutting it from the source.
// The sizes and quality are the ones the phone uses for a new upload.
function derivedCopies(source: PhotonImage, sizes: ReturnType<typeof outputSizes>): DerivedCopies {
  const display = resized(source, sizes.display);
  try {
    const thumb = encodeWith(display, sizes.thumb, thumbnailJpeg);
    return { display: display.get_bytes_jpeg(DERIVED_JPEG_QUALITY), thumb };
  } finally {
    display.free();
  }
}

const DIMENSIONS_REFUSED = "image dimensions are not allowed";

function sizesOf(source: PhotonImage) {
  if (!dimensionsAllowed(source.get_width(), source.get_height())) throw new Error(DIMENSIONS_REFUSED);
  return outputSizes(source.get_width(), source.get_height());
}

// The picture the way up it is meant to be seen. An upright one is returned as it is, which costs nothing. A turned one
// is made as a new picture and the stored-sideways one is freed at once, because every pixel costs four bytes of memory.
// Every copy is cut from this one picture, so the turn happens once and no copy can miss it.
function oriented(source: PhotonImage, orientation: Orientation): PhotonImage {
  if (orientation === 1) return source;
  try {
    const turned = orientPixels(source.get_raw_pixels(), source.get_width(), source.get_height(), orientation);
    source.free();
    return new PhotonImage(turned.pixels, turned.width, turned.height);
  } catch (error) {
    source.free();
    throw error;
  }
}

// The master in the format its key says. Both are written without EXIF, so the master is already upright.
const encodeMaster: Record<MasterFormat, (image: PhotonImage) => Uint8Array> = {
  jpeg: (image) => image.get_bytes_jpeg(MASTER_JPEG_QUALITY),
  webp: (image) => image.get_bytes_webp(),
};

// Photon writes no EXIF, so no copy carries an orientation tag for a browser to apply a second time.
function encodeAll(decoded: PhotonImage, orientation: Orientation, masterFormat: MasterFormat): EncodedPhoto {
  // Turning swaps the sides but not the pixel count, so the limits are checked first and a refused picture is never turned.
  if (!dimensionsAllowed(decoded.get_width(), decoded.get_height())) {
    decoded.free();
    throw new Error(DIMENSIONS_REFUSED);
  }
  const source = oriented(decoded, orientation);
  try {
    const sizes = sizesOf(source);
    const master = encodeWith(source, sizes.master, encodeMaster[masterFormat]);
    return { master, ...derivedCopies(source, sizes), width: sizes.master.width, height: sizes.master.height };
  } finally {
    source.free();
  }
}

function encodeWith(source: PhotonImage, size: Size, encode: (image: PhotonImage) => Uint8Array): Uint8Array {
  const image = resized(source, size);
  try {
    return encode(image);
  } finally {
    image.free();
  }
}

// Makes the display and thumbnail copies again from a stored master, for photographs saved before they existed
// in this form. The width and height it returns are the master's own, the same pair a new upload saves.
export function encodeDerivedCopies(master: Uint8Array): DerivedCopies & { width: number; height: number } {
  const source = PhotonImage.new_from_byteslice(master);
  try {
    const sizes = sizesOf(source);
    return { ...derivedCopies(source, sizes), width: source.get_width(), height: source.get_height() };
  } finally {
    source.free();
  }
}

// Makes all three copies again from a stored master that was saved sideways, turning each the way an EXIF orientation
// says. The stored master has no EXIF block (the encoder never wrote one), so the orientation has to be given. The new
// master is written in the format it is stored in, because it goes back under the same key: a lossless WebP master is
// the old one with its pixels moved and none changed, so turning it back by the opposite orientation is exact, while a
// JPEG master is encoded once more.
export function reorientPhoto(master: Uint8Array, orientation: Orientation, masterFormat: MasterFormat): EncodedPhoto {
  return encodeAll(PhotonImage.new_from_byteslice(master), orientation, masterFormat);
}
