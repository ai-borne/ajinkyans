import type { CoreClient } from "./queries";

// The two public counts the landing page shows: members who can open the archive now, and the batches they cover.
// Sunil's decision: real counts only, never inflated. So a RealCounts is made in exactly one place, the parse below, from
// what public_counts() returned, and from nothing else. Its brand is private to this file, the value is frozen, and
// isRealCounts recognises only values the parse made, so a lookalike or a copy is never one.
declare const realCountsBrand: unique symbol;
export type RealCounts = { readonly alumni: number; readonly batches: number; readonly [realCountsBrand]: true };

const made = new WeakSet<object>();
const FIELDS = ["alumni", "batches"] as const;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** True only for a value parsePublicCounts made. */
export const isRealCounts = (value: unknown): value is RealCounts => typeof value === "object" && value !== null && made.has(value);

/**
 * The database's answer as RealCounts, or null for anything but exactly one row of exactly two whole numbers that the
 * database could have produced (never more batches than members, and batches only when there are members).
 */
export function parsePublicCounts(data: unknown): RealCounts | null {
  if (!Array.isArray(data) || data.length !== 1) return null;
  const [row] = data as unknown[];
  if (typeof row !== "object" || row === null || Array.isArray(row)) return null;
  const keys = Object.keys(row).sort();
  if (keys.length !== FIELDS.length || FIELDS.some((field, index) => keys[index] !== field)) return null;
  const { alumni, batches } = row as Record<(typeof FIELDS)[number], unknown>;
  if (!isCount(alumni) || !isCount(batches)) return null;
  if (batches > alumni || (alumni > 0) !== (batches > 0)) return null;
  const counts = Object.freeze({ alumni, batches }) as RealCounts;
  made.add(counts);
  return counts;
}

type CountsClient = Pick<CoreClient, "rpc">;

/** Asks public_counts(), which takes nothing, and parses the answer. Null on any error, so the page shows no figure. */
export async function fetchPublicCounts(client: CountsClient): Promise<RealCounts | null> {
  try {
    const { data, error } = await client.rpc("public_counts");
    return error ? null : parsePublicCounts(data);
  } catch {
    return null;
  }
}
