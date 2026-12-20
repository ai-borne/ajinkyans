import { PHOTO_PAGE_SIZE, SHARE_KINDS, type ShareKind } from "./constants";
import type { ShareLinkInsert, SharedPhotoCard } from "./database-family-links";
import type { DatabaseFunctions } from "./database-functions";
import type { FeedCursor } from "./feed-query";
import type { CoreClient } from "./queries";
import { SHARE_HASH_PATTERN } from "./share-token";

// What a member shares with family: one photograph, one batch, their own photographs, or the whole archive.
export type ShareTarget =
  | { kind: "photo"; photoId: string }
  | { kind: "batch"; batchYear: number }
  | { kind: "member" }
  | { kind: "archive" };

export type ShareHeader = { sharerName: string; sharerPassoutYear: number; kind: ShareKind; batchYear: number | null };
// "not_found": no live link has this hash (never made, revoked, or the sharer is no longer a member).
// "failed": the database refused, answered with something odd, or the call itself went wrong.
export type ShareHeaderResult = { ok: true; header: ShareHeader } | { ok: false; reason: "not_found" | "failed" };
export type SharedPhotosResult = { ok: true; photos: SharedPhotoCard[] } | { ok: false; reason: "failed" };

// Both calls are made by the server's own client: the database grants them to the service role only.
type ShareClient = Pick<CoreClient, "rpc">;

// The row the server writes for a new link. Each kind carries exactly its own target, as the table's check demands.
export function shareLinkRow(input: { id: string; createdBy: string; tokenHash: string; target: ShareTarget }): ShareLinkInsert {
  const { target } = input;
  return {
    id: input.id,
    token_hash: input.tokenHash,
    created_by: input.createdBy,
    kind: target.kind,
    photo_id: target.kind === "photo" ? target.photoId : null,
    batch_year: target.kind === "batch" ? target.batchYear : null,
  };
}

const headerKeys = ["batch_year", "kind", "sharer_passout_year", "sharer_username"];
const isKind = (value: unknown): value is ShareKind => (SHARE_KINDS as readonly unknown[]).includes(value);

// Only the four facts the family view may show. Anything more, or anything else, is refused rather than passed on.
function parseHeader(row: unknown): ShareHeader | null {
  if (typeof row !== "object" || row === null) return null;
  const record = row as Record<string, unknown>;
  if (Object.keys(record).sort().join() !== headerKeys.join()) return null;
  const { sharer_username: name, sharer_passout_year: year, kind, batch_year: batch } = record;
  if (typeof name !== "string" || !Number.isInteger(year) || !isKind(kind)) return null;
  if (batch !== null && !Number.isInteger(batch)) return null;
  return { sharerName: name, sharerPassoutYear: year as number, kind, batchYear: batch as number | null };
}

export async function fetchShareHeader(client: ShareClient, tokenHash: string): Promise<ShareHeaderResult> {
  if (!SHARE_HASH_PATTERN.test(tokenHash)) return { ok: false, reason: "not_found" };
  try {
    const { data, error } = await client.rpc("share_link_header", { p_token_hash: tokenHash });
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    if (data.length === 0) return { ok: false, reason: "not_found" };
    const header = parseHeader(data[0]);
    return header ? { ok: true, header } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// Exactly what shared_photos is sent for one page, newest posted first. The database refuses a page over PHOTO_PAGE_MAX.
export function sharedPhotosArgs(tokenHash: string, cursor: FeedCursor | null): DatabaseFunctions["shared_photos"]["Args"] {
  return {
    p_token_hash: tokenHash,
    p_cursor_created_at: cursor?.createdAt ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: PHOTO_PAGE_SIZE,
  };
}

export async function fetchSharedPhotos(client: ShareClient, tokenHash: string, cursor: FeedCursor | null): Promise<SharedPhotosResult> {
  if (!SHARE_HASH_PATTERN.test(tokenHash)) return { ok: true, photos: [] };
  try {
    const { data, error } = await client.rpc("shared_photos", sharedPhotosArgs(tokenHash, cursor));
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, photos: data };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
