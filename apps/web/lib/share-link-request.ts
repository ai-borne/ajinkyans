import { SHARE_KINDS, photoIdPattern, type ShareKind } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { memberFetch } from "./member-fetch";

/** The server's family-link routes: make or list (one address), and revoke one link by its id. */
export const SHARE_LINK_PATHS = {
  make: "/api/v1/shares",
  revoke: (id: string) => `/api/v1/shares/${id}/revoke`,
} as const;

export type ShareLinkAnswer = { url: string } | { error: string };
export type OwnShareLinkRow = { id: string; kind: ShareKind; batchYear: number | null; createdAt: string; expiresAt: string };

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/** Asks the server for a fresh family link for one batch, with the member's own session. */
export async function requestShareLink(batchYear: number, fetcher: Fetch = memberFetch): Promise<ShareLinkAnswer> {
  try {
    const response = await fetcher(SHARE_LINK_PATHS.make, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "batch", batchYear }),
    });
    const body = (await response.json()) as { url?: unknown; error?: unknown };
    if (response.ok && typeof body.url === "string") return { url: body.url };
    return { error: typeof body.error === "string" ? body.error : copy.share.familyFailed };
  } catch {
    return { error: copy.share.familyFailed };
  }
}

function isOwnLink(row: unknown): row is OwnShareLinkRow {
  if (typeof row !== "object" || row === null) return false;
  const { id, kind, batchYear, createdAt, expiresAt } = row as Record<string, unknown>;
  return (
    typeof id === "string" &&
    photoIdPattern.test(id) &&
    (SHARE_KINDS as readonly unknown[]).includes(kind) &&
    (batchYear === null || Number.isInteger(batchYear)) &&
    typeof createdAt === "string" &&
    typeof expiresAt === "string"
  );
}

/** The member's own live family links, as the server lists them. Throws the content file's sentence when it cannot. */
export async function listShareLinks(fetcher: Fetch = memberFetch): Promise<OwnShareLinkRow[]> {
  try {
    const response = await fetcher(SHARE_LINK_PATHS.make, { credentials: "include" });
    const body = (await response.json()) as { links?: unknown };
    if (response.ok && Array.isArray(body.links)) return body.links.filter(isOwnLink);
  } catch {
    // Said below, in the content file's words.
  }
  throw new Error(copy.shared.loadFailed);
}

/** Revokes one of the member's links. Nothing is asked for an id that is not an id. */
export async function revokeShareLinkRequest(id: string, fetcher: Fetch = memberFetch): Promise<boolean> {
  if (!photoIdPattern.test(id)) return false;
  try {
    const response = await fetcher(SHARE_LINK_PATHS.revoke(id), { method: "POST", credentials: "include" });
    const body = (await response.json()) as { ok?: unknown };
    return response.ok && body.ok === true;
  } catch {
    return false;
  }
}
