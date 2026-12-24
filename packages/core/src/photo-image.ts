import { DISPLAY_MAX_EDGE, MASTER_MAX_EDGE, THUMB_MAX_EDGE } from "./constants";

// The copies of one photograph, smallest first. The image address only ever takes one of these.
export const PHOTO_IMAGE_VARIANTS = ["thumb", "display", "master"] as const;
export type PhotoImageVariant = (typeof PHOTO_IMAGE_VARIANTS)[number];

// The copies the family link may show. It never shows the original.
export const FAMILY_IMAGE_VARIANTS = ["thumb", "display"] as const satisfies readonly PhotoImageVariant[];
export type FamilyImageVariant = (typeof FAMILY_IMAGE_VARIANTS)[number];

// How long a family visitor's browser keeps a copy whose address carries the photograph's current version. Short, because
// the link itself ends and can be taken back. A member's photographs are kept another way (device-photos.ts).
export const FAMILY_IMAGE_SECONDS = 60 * 60;

export function isPhotoImageVariant(value: unknown): value is PhotoImageVariant {
  return typeof value === "string" && (PHOTO_IMAGE_VARIANTS as readonly string[]).includes(value);
}

export function isFamilyImageVariant(value: unknown): value is FamilyImageVariant {
  return typeof value === "string" && (FAMILY_IMAGE_VARIANTS as readonly string[]).includes(value);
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
  return version != null && photoVersionPattern.test(version) ? `${path}?${PHOTO_LINK_PARAMS.version}=${version}` : path;
}

/**
 * The server's proof, sent with a photograph's card, that this member may load its two small copies until a set time (seconds
 * since 1970). It is signed for one member, so it opens nothing for anybody else. `by` is who added the photograph.
 */
export type PhotoLink = { by: string; until: number; signature: string };
/** What the version, and each part of the proof, is called in an address. */
export const PHOTO_LINK_PARAMS = { version: "v", by: "by", until: "until", signature: "sig" } as const;

// The address a copy loads from. It holds the id, the copy and the version, so a kept file is never out
// of date: a changed photograph loads from a new address. A proof may follow, but never for the original.
export function photoImagePath(id: string, variant: PhotoImageVariant, version?: string | null, link?: PhotoLink | null): string {
  const path = `/api/v1/photos/${id}/image/${variant}`;
  const address = versioned(path, version);
  if (!link || address === path || variant === "master") return address;
  const proof = new URLSearchParams({
    [PHOTO_LINK_PARAMS.by]: link.by,
    [PHOTO_LINK_PARAMS.until]: String(link.until),
    [PHOTO_LINK_PARAMS.signature]: link.signature,
  });
  return `${address}&${proof}`;
}

// The same, for a batch family link (Phase 11), checked by that link's own cookie.
export function sharedImagePath(id: string, variant: FamilyImageVariant, version?: string | null): string {
  return versioned(`/api/v1/shared/photos/${id}/image/${variant}`, version);
}

// A photograph id is a UUID. Anything else is refused before it reaches the database or storage.
export const photoIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
