import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE } from "@ajinkyans/core";
import { PhotonImage, SamplingFilter, resize } from "@cf-wasm/photon/workerd";

const MAX_DIMENSION = 12_000;
const MAX_PIXELS = 40_000_000;

function fitted(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function reencodeWebp(bytes: Uint8Array): { display: Uint8Array; master: Uint8Array } {
  const source = PhotonImage.new_from_byteslice(bytes);
  let master: PhotonImage | null = null;
  let display: PhotonImage | null = null;
  try {
    const width = source.get_width();
    const height = source.get_height();
    if (width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
      throw new Error("image dimensions are not allowed");
    }
    const masterSize = fitted(width, height, MASTER_MAX_EDGE);
    const displaySize = fitted(width, height, DISPLAY_MAX_EDGE);
    master = resize(source, masterSize.width, masterSize.height, SamplingFilter.Lanczos3);
    const masterBytes = master.get_bytes_webp();
    if (displaySize.width === masterSize.width && displaySize.height === masterSize.height) {
      return { display: masterBytes, master: masterBytes };
    }
    display = resize(source, displaySize.width, displaySize.height, SamplingFilter.Lanczos3);
    return { display: display.get_bytes_webp(), master: masterBytes };
  } finally {
    display?.free();
    master?.free();
    source.free();
  }
}
