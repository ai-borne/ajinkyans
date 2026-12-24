import { PHOTO_PAGE_SIZE, SHARE_KINDS, type ShareKind } from "./constants";
import type { ShareLinkInsert } from "./database-family-links";
import type { DatabaseFunctions } from "./database-functions";
import { postFromSharedRow, type FeedPost } from "./feed-post";
import type { FeedCursor } from "./feed-query";
import type { CoreClient } from "./queries";
import { SHARE_HASH_PATTERN } from "./share-token";

// What a member shares with family. Since Phase 11 only a batch (Sunil's decision 3 of 20 December 2026); the database
// refuses any other kind too. A photograph is sent as itself, never as a link.
export type ShareTarget = { kind: "batch"; batchYear: number };

export type ShareHeader = { sharerName: string; sharerPassoutYear: number; kind: ShareKind; batchYear: number | null };
// "not_found": no live link has this hash (never made, revoked, or the sharer is no longer a member).
// "failed": the database refused, answered with something odd, or the call itself went wrong.
export type ShareHeaderResult = { ok: true; header: ShareHeader } | { ok: false; reason: "not_found" | "failed" };
// What a family visitor can ask for: a page, from where it starts, or one post.
export type SharedAsk = { cursor?: FeedCursor | null; postId?: string | null };
export type SharedPostsResult = { ok: true; posts: FeedPost[] } | { ok: false; reason: "failed" };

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
    photo_id: null,
    batch_year: target.batchYear,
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

// Exactly what shared_posts is sent for one page, newest first, or for one post. The database refuses a page over PHOTO_PAGE_SIZE.
export function sharedPostsArgs(tokenHash: string, asked: SharedAsk): DatabaseFunctions["shared_posts"]["Args"] {
  return {
    p_token_hash: tokenHash,
    p_cursor_created_at: asked.cursor?.createdAt ?? null,
    p_cursor_id: asked.cursor?.id ?? null,
    p_limit: PHOTO_PAGE_SIZE,
    p_post_id: asked.postId ?? null,
  };
}

export async function fetchSharedPosts(client: ShareClient, tokenHash: string, asked: SharedAsk): Promise<SharedPostsResult> {
  if (!SHARE_HASH_PATTERN.test(tokenHash)) return { ok: true, posts: [] };
  try {
    const { data, error } = await client.rpc("shared_posts", sharedPostsArgs(tokenHash, asked));
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, posts: data.map(postFromSharedRow) };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
