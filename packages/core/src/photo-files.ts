const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);
const PHOTO_TYPES = new Set(["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp", ...HEIC_TYPES]);
const HEIC_NAME = /\.(heic|heif)$/i;
const PHOTO_NAME = /\.(jpe?g|png|webp|heic|heif)$/i;

type NamedFile = { name: string; type: string };

export function isHeicFile(file: NamedFile): boolean {
  return HEIC_TYPES.has(file.type.toLowerCase()) || HEIC_NAME.test(file.name);
}

// Decides only whether the phone may try to open a file as a photograph. The server checks the real bytes it is sent.
export function isPhotoFile(file: NamedFile): boolean {
  const type = file.type.trim().toLowerCase();
  if (type) return PHOTO_TYPES.has(type);
  return PHOTO_NAME.test(file.name);
}
