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

// Makes the lossless WebP master and the two small JPEG copies from one upload.
// Each resized picture is freed as soon as it is encoded, because every pixel costs four bytes of memory.
// The thumbnail is cut from the display picture, which is cheaper than cutting it from the full-size source.
export function encodePhoto(bytes: Uint8Array): EncodedPhoto {
  const source = PhotonImage.new_from_byteslice(bytes);
  try {
    if (!dimensionsAllowed(source.get_width(), source.get_height())) {
      throw new Error("image dimensions are not allowed");
    }
    const sizes = outputSizes(source.get_width(), source.get_height());
    const master = encodeWith(source, sizes.master, (image) => image.get_bytes_webp());
    const display = resized(source, sizes.display);
    try {
      const thumb = encodeWith(display, sizes.thumb, (image) => image.get_bytes_jpeg(DERIVED_JPEG_QUALITY));
      return {
        master,
        display: display.get_bytes_jpeg(DERIVED_JPEG_QUALITY),
        thumb,
        width: sizes.master.width,
        height: sizes.master.height,
      };
    } finally {
      display.free();
    }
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

// Makes a thumbnail from a stored master, for photographs saved before thumbnails existed.
// The width and height it returns are the master's own, the same pair a new upload saves.
export function encodeThumbnail(master: Uint8Array): { thumb: Uint8Array; width: number; height: number } {
  const source = PhotonImage.new_from_byteslice(master);
  try {
    const width = source.get_width();
    const height = source.get_height();
    if (!dimensionsAllowed(width, height)) throw new Error("image dimensions are not allowed");
    const thumb = encodeWith(source, outputSizes(width, height).thumb, (image) => image.get_bytes_jpeg(DERIVED_JPEG_QUALITY));
    return { thumb, width, height };
  } finally {
    source.free();
  }
}
