import { DERIVED_JPEG_QUALITY } from "@ajinkyans/core";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon";
import { dimensionsAllowed, outputSizes, type Size } from "./image-sizes";

export type EncodedPhoto = {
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

type DerivedCopies = { display: Uint8Array; thumb: Uint8Array };

// The display JPEG, and the thumbnail cut from the display picture, which is cheaper than cutting it from the source.
// One place makes both, so an upload and a regenerated photograph get the same sizes and quality.
function derivedCopies(source: PhotonImage, sizes: ReturnType<typeof outputSizes>): DerivedCopies {
  const display = resized(source, sizes.display);
  try {
    const thumb = encodeWith(display, sizes.thumb, (image) => image.get_bytes_jpeg(DERIVED_JPEG_QUALITY));
    return { display: display.get_bytes_jpeg(DERIVED_JPEG_QUALITY), thumb };
  } finally {
    display.free();
  }
}

function sizesOf(source: PhotonImage) {
  if (!dimensionsAllowed(source.get_width(), source.get_height())) {
    throw new Error("image dimensions are not allowed");
  }
  return outputSizes(source.get_width(), source.get_height());
}

// Makes the lossless WebP master and the two small JPEG copies from one upload.
// Each resized picture is freed as soon as it is encoded, because every pixel costs four bytes of memory.
export function encodePhoto(bytes: Uint8Array): EncodedPhoto {
  const source = PhotonImage.new_from_byteslice(bytes);
  try {
    const sizes = sizesOf(source);
    const master = encodeWith(source, sizes.master, (image) => image.get_bytes_webp());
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
