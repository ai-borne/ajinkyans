import { isOrientation, type Orientation } from "./image-orientation";

// A photograph that has been turned by --fix-orientation gets a small marker file beside its pictures. It holds the
// orientation and two SHA-256 hashes of the master: how it was before the turn and how it is after. A second run reads
// the marker and compares the master that is stored now with those two hashes, so the same photograph is never turned
// twice, and a run that stopped half way can still be finished. The marker holds no key, address or name.
export type FixMarker = { orientation: Orientation; before: string; after: string };

export type FixCheck = { state: "fresh" } | { state: "unfinished" } | { state: "done" } | { state: "refused"; reason: string };

const HASH = /^[0-9a-f]{64}$/;
const FIELDS = ["after", "before", "orientation"];

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function encodeMarker(marker: FixMarker): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(marker));
}

// Exactly the three fields, nothing else. Anything that is not that is not trusted.
export function parseMarker(bytes: Uint8Array): FixMarker | null {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join() !== FIELDS.join()) return null;
  const { orientation, before, after } = record;
  if (typeof orientation !== "number" || !isOrientation(orientation)) return null;
  if (typeof before !== "string" || typeof after !== "string" || !HASH.test(before) || !HASH.test(after)) return null;
  return { orientation, before, after };
}

const UNREADABLE = "the marker of an earlier fix cannot be read; the photograph was not touched";
const UNKNOWN = "the stored master is not the one an earlier fix saw or made; the photograph was not touched, check it by eye";

// What a fix may do, given the marker found beside the photograph (null if none) and the master stored now.
export async function checkFix(markerBytes: Uint8Array | null, master: Uint8Array): Promise<FixCheck> {
  if (markerBytes === null) return { state: "fresh" };
  const marker = parseMarker(markerBytes);
  if (!marker) return { state: "refused", reason: UNREADABLE };
  const now = await sha256Hex(master);
  if (now === marker.after) return { state: "done" };
  if (now === marker.before) return { state: "unfinished" };
  return { state: "refused", reason: UNKNOWN };
}
