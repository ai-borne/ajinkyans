// Test support: hand-built JPEG files, so a test can say exactly which parts a file has. The scan is not a real picture;
// the checker under test reads a file's structure and never decodes it.
export const segment = (marker: number, body: readonly number[]): number[] => [
  0xff,
  marker,
  ((body.length + 2) >> 8) & 0xff,
  (body.length + 2) & 0xff,
  ...body,
];

const text = (value: string): number[] => [...new TextEncoder().encode(value)];

export const jfif = segment(0xe0, [...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const exif = segment(0xe1, [...text("Exif\0\0"), ...text("GPS 17.68 73.99")]);
export const comment = segment(0xfe, text("made with a phone"));
export const tables = segment(0xdb, [0, ...Array.from({ length: 64 }, () => 1)]);
export const scan = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
export const end = [0xff, 0xd9];

export function frame(width: number, height: number, options: { marker?: number; precision?: number; parts?: number } = {}): number[] {
  const { marker = 0xc0, precision = 8, parts = 3 } = options;
  const channels = Array.from({ length: parts }, (_, index) => [index + 1, 0x11, 0]).flat();
  return segment(marker, [precision, height >> 8, height & 0xff, width >> 8, width & 0xff, parts, ...channels]);
}

export const jpegOf = (...parts: readonly number[][]): Uint8Array => Uint8Array.from([0xff, 0xd8, ...parts.flat()]);

export const plainJpeg = (width: number, height: number): Uint8Array => jpegOf(jfif, tables, frame(width, height), scan, end);
