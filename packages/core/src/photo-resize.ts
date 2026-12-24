import { DERIVED_QUALITIES, MASTER_EDGES, MASTER_MAX_PIXELS, MASTER_QUALITIES, MAX_COPY_BYTES, THUMB_QUALITIES, THUMB_TARGET_BYTES } from "./constants";
import { derivedSizes, fittedSize, type Size } from "./image-sizes";
import type { PhotoCopies } from "./photo-copies";

// Makes a photograph's three copies on the member's own device. The sizes, qualities and limits are decided here; the
// picture work is done by tools each platform brings, so the website and the Android and iPhone apps make the same copies.

// `Picture` is an open picture in the platform's own form, and `File` an encoded one.
export type PictureTools<Picture, File extends { size: number }> = {
  resize: (picture: Picture, size: Size) => Promise<Picture>;
  // Quality is out of 100. Null when the platform cannot write it.
  encodeJpeg: (picture: Picture, quality: number) => Promise<File | null>;
  // Lets go of a picture's memory. Every pixel costs four bytes, and a phone has little to spare.
  release: (picture: Picture) => void;
};

export type MadeCopies<File> = Size & { copies: PhotoCopies<File> };

const usable = (value: number): boolean => Number.isFinite(value) && value >= 1;

function underPixelLimit(size: Size): Size {
  const pixels = size.width * size.height;
  if (pixels <= MASTER_MAX_PIXELS) return size;
  const scale = Math.sqrt(MASTER_MAX_PIXELS / pixels);
  return { width: Math.floor(size.width * scale), height: Math.floor(size.height * scale) };
}

// The master sizes to try, largest first. A photograph is never enlarged, and no size is tried twice.
export function masterSizes(width: number, height: number): Size[] {
  if (!usable(width) || !usable(height)) return [];
  const longest = Math.max(width, height);
  return MASTER_EDGES.filter((edge, index) => index === 0 || edge < longest).map((edge) =>
    underPixelLimit(fittedSize(width, height, edge)),
  );
}

// The best quality that fits the limit, or null. A phone that runs out of memory counts as not fitting.
async function encodeWithin<Picture, File extends { size: number }>(
  tools: PictureTools<Picture, File>,
  picture: Picture,
  qualities: readonly number[],
  maxBytes: number,
): Promise<File | null> {
  for (const quality of qualities) {
    try {
      const file = await tools.encodeJpeg(picture, quality);
      if (file && file.size > 0 && file.size <= maxBytes) return file;
    } catch {
      return null;
    }
  }
  return null;
}

async function copiesAt<Picture, File extends { size: number }>(
  tools: PictureTools<Picture, File>,
  source: Picture,
  size: Size,
): Promise<PhotoCopies<File> | null> {
  const open: Picture[] = [];
  const resized = async (from: Picture, to: Size) => {
    const picture = await tools.resize(from, to);
    open.push(picture);
    return picture;
  };
  try {
    const masterPicture = await resized(source, size);
    const master = await encodeWithin(tools, masterPicture, MASTER_QUALITIES, MAX_COPY_BYTES.master);
    if (!master) return null;
    // Each small copy is cut from the next one up, which is quicker than from the source and looks as good.
    const sizes = derivedSizes(size);
    const displayPicture = await resized(masterPicture, sizes.display);
    const display = await encodeWithin(tools, displayPicture, DERIVED_QUALITIES, MAX_COPY_BYTES.display);
    if (!display) return null;
    const thumbPicture = await resized(displayPicture, sizes.thumb);
    const thumb =
      (await encodeWithin(tools, thumbPicture, THUMB_QUALITIES, THUMB_TARGET_BYTES)) ??
      (await encodeWithin(tools, thumbPicture, THUMB_QUALITIES.slice(-1), MAX_COPY_BYTES.thumb));
    return thumb && { master, display, thumb };
  } catch {
    return null;
  } finally {
    for (const picture of open) tools.release(picture);
  }
}

// Tries one size at a time, best first, and returns the first set of copies that fits. Null when none does. The picture
// it is given is left open for the caller to let go of.
export async function makePhotoCopies<Picture extends Size, File extends { size: number }>(
  source: Picture,
  tools: PictureTools<Picture, File>,
): Promise<MadeCopies<File> | null> {
  for (const size of masterSizes(source.width, source.height)) {
    const copies = await copiesAt(tools, source, size);
    if (copies) return { copies, ...size };
  }
  return null;
}
