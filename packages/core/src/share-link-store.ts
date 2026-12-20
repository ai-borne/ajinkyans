import { SHARE_KINDS, type ShareKind } from "./constants";
import type { CoreClient } from "./queries";
import { shareLinkRow } from "./share-links";
import { SHARE_HASH_PATTERN, issueShareToken } from "./share-token";

// What the server does with share links, always with its own client (the service role): make one for a batch, list a
// member's own, revoke one, and ask whether a live link shows a photograph. The database decides each link's end (72
// hours after it is made) and refuses anything but a batch; nothing here can choose either.
type ServiceClient = Pick<CoreClient, "from" | "rpc">;

export type OwnShareLink = { id: string; kind: ShareKind; batchYear: number | null; createdAt: string; expiresAt: string };
export type MakeShareLinkResult = { ok: true; token: string; expiresAt: string } | { ok: false; reason: "limit" | "failed" };
export type OwnShareLinksResult = { ok: true; links: OwnShareLink[] } | { ok: false };
export type RevokeShareLinkResult = "revoked" | "not_found" | "failed";

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The database's answer when a member already holds SHARE_LINK_LIVE_LIMIT live links.
const TOO_MANY_LINKS = "53400";

function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/**
 * Makes a fresh batch link. The link's id is made first (linkId, a new random UUID), the token is derived from it, and
 * only the token's hash is written. The token goes back to the member once, to share; it is never stored or logged.
 */
export async function makeShareLink(
  service: ServiceClient,
  input: { secret: string; createdBy: string; batchYear: number; linkId: string },
): Promise<MakeShareLinkResult> {
  if (!ID_PATTERN.test(input.linkId)) return { ok: false, reason: "failed" };
  try {
    const issued = await issueShareToken({ secret: input.secret, linkId: input.linkId });
    const row = shareLinkRow({ id: input.linkId, createdBy: input.createdBy, tokenHash: issued.hash, target: { kind: "batch", batchYear: input.batchYear } });
    const { data, error } = await service.from("share_links").insert(row).select("expires_at").single();
    if (error) return { ok: false, reason: errorCode(error) === TOO_MANY_LINKS ? "limit" : "failed" };
    const expiresAt = (data as { expires_at?: unknown } | null)?.expires_at;
    if (typeof expiresAt !== "string") return { ok: false, reason: "failed" };
    return { ok: true, token: issued.token, expiresAt };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

const isKind = (value: unknown): value is ShareKind => (SHARE_KINDS as readonly unknown[]).includes(value);

function parseOwnLink(row: unknown): OwnShareLink | null {
  if (typeof row !== "object" || row === null) return null;
  const { id, kind, batch_year: batchYear, created_at: createdAt, expires_at: expiresAt } = row as Record<string, unknown>;
  if (typeof id !== "string" || !isKind(kind) || typeof createdAt !== "string" || typeof expiresAt !== "string") return null;
  if (batchYear !== null && !Number.isInteger(batchYear)) return null;
  return { id, kind, batchYear: batchYear as number | null, createdAt, expiresAt };
}

/** The member's own links that still work (not revoked, not over), newest first. Never a hash. */
export async function fetchOwnShareLinks(service: ServiceClient, memberId: string, now: Date): Promise<OwnShareLinksResult> {
  try {
    const { data, error } = await service
      .from("share_links")
      .select("id, kind, batch_year, created_at, expires_at")
      .eq("created_by", memberId)
      .is("revoked_at", null)
      .gt("expires_at", now.toISOString())
      .order("created_at", { ascending: false });
    if (error || !Array.isArray(data)) return { ok: false };
    const links = data.map(parseOwnLink);
    return links.every((link) => link !== null) ? { ok: true, links: links as OwnShareLink[] } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Revokes a live link: the member's own, or anyone's for an admin. The server decides who is an admin. */
export async function revokeShareLink(
  service: ServiceClient,
  input: { linkId: string; memberId: string; admin: boolean; now: Date },
): Promise<RevokeShareLinkResult> {
  if (!ID_PATTERN.test(input.linkId)) return "not_found";
  try {
    const live = service.from("share_links").update({ revoked_at: input.now.toISOString() }).eq("id", input.linkId).is("revoked_at", null);
    const { data, error } = await (input.admin ? live : live.eq("created_by", input.memberId)).select("id");
    if (error || !Array.isArray(data)) return "failed";
    return data.length > 0 ? "revoked" : "not_found";
  } catch {
    return "failed";
  }
}

/** Whether the live link with this hash shows this photograph: the database's one rule, asked by the image route. */
export async function sharedPhotoShown(service: ServiceClient, tokenHash: string, photoId: string): Promise<boolean> {
  if (!SHARE_HASH_PATTERN.test(tokenHash) || !ID_PATTERN.test(photoId)) return false;
  try {
    const { data, error } = await service.rpc("share_link_shows", { p_token_hash: tokenHash, p_photo_id: photoId });
    return !error && data === true;
  } catch {
    return false;
  }
}
