import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE } from "./constants";

// The copies of one photograph, smallest first. The image address only ever takes one of these.
export const PHOTO_IMAGE_VARIANTS = ["thumb", "display", "master"] as const;
export type PhotoImageVariant = (typeof PHOTO_IMAGE_VARIANTS)[number];

// The copies the family link may show. It never shows the original.
export const GLANCE_IMAGE_VARIANTS = ["thumb", "display"] as const satisfies readonly PhotoImageVariant[];
export type GlanceImageVariant = (typeof GLANCE_IMAGE_VARIANTS)[number];

// How long a browser keeps a copy whose address carries the photograph's current version. The version changes
// whenever the files change, so a kept copy can never be out of date: a changed photograph has a new address.
export const PHOTO_IMAGE_IMMUTABLE_SECONDS = 365 * 24 * 60 * 60;

export function isPhotoImageVariant(value: unknown): value is PhotoImageVariant {
  return typeof value === "string" && (PHOTO_IMAGE_VARIANTS as readonly string[]).includes(value);
}

export function isGlanceImageVariant(value: unknown): value is GlanceImageVariant {
  return typeof value === "string" && (GLANCE_IMAGE_VARIANTS as readonly string[]).includes(value);
}

export function variantMaxEdge(variant: PhotoImageVariant): number {
  if (variant === "thumb") return THUMB_MAX_EDGE;
  if (variant === "display") return DISPLAY_MAX_EDGE;
  return MASTER_MAX_EDGE;
}

// A version is digits only: the photograph's updated_at in microseconds. Anything else is left out of an address.
export const photoVersionPattern = /^[0-9]{1,24}$/;

const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/;
const MS_PER_MINUTE = 60_000;

function offsetMinutes(zone: string): number {
  if (zone === "Z") return 0;
  const digits = zone.slice(1).replace(":", "");
  const minutes = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2) || 0);
  return zone.startsWith("-") ? -minutes : minutes;
}

// The version of a photograph's files: its updated_at as digits, to the microsecond. The database moves updated_at on
// every change to the row, so the version is new whenever the files are. The same instant gives the same version
// however the database spells it. A missing or unreadable time gives nothing, and the address is left unversioned.
export function photoVersion(updatedAt: string | null | undefined): string | null {
  const match = typeof updatedAt === "string" ? TIMESTAMP.exec(updatedAt) : null;
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  const whole = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(whole);
  const real = check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  if (!real || hour > 23 || minute > 59 || second > 59) return null;
  const fraction = (match[7] ?? "").padEnd(6, "0");
  const milliseconds = whole - offsetMinutes(match[8]!) * MS_PER_MINUTE + Number(fraction.slice(0, 3));
  return milliseconds < 0 ? null : `${milliseconds}${fraction.slice(3)}`;
}

function versioned(path: string, version: string | null | undefined): string {
  return version != null && photoVersionPattern.test(version) ? `${path}?v=${version}` : path;
}

// The address a copy loads from. It holds the id, the copy and the version, so a browser can keep the file for as
// long as the version stands, and a changed photograph loads from a new address.
export function photoImagePath(id: string, variant: PhotoImageVariant, version?: string | null): string {
  return versioned(`/api/v1/photos/${id}/image/${variant}`, version);
}

// The same, for the family link, which has no member session and is checked by its own cookie.
export function glanceImagePath(id: string, variant: GlanceImageVariant, version?: string | null): string {
  return versioned(`/api/v1/glance/photos/${id}/image/${variant}`, version);
}

// The same, for a batch family link (Phase 11), checked by that link's own cookie.
export function sharedImagePath(id: string, variant: GlanceImageVariant, version?: string | null): string {
  return versioned(`/api/v1/shared/photos/${id}/image/${variant}`, version);
}

// A photograph id is a UUID. Anything else is refused before it reaches the database or storage.
export const photoIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
