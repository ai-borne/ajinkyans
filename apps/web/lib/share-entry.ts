import { SHARE_TOKEN_PATTERN, fetchShareHeader, hashShareToken } from "@ajinkyans/core";
import { acceptFamilyToken } from "./family-entry";
import type { FamilyDb } from "./family-service";

export type ShareNotice = "ended" | "limited";
export type ShareTokenResult = { hash: string } | { notice: ShareNotice };

// A batch family link's hash, when its token belongs to a live link: not revoked, not expired, and its sharer still a
// member. The database's one "is this link live" rule decides, through share_link_header.
async function liveShareHash(service: FamilyDb, token: string): Promise<string | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const hash = await hashShareToken(token);
  const header = await fetchShareHeader(service, hash);
  return header.ok ? hash : null;
}

/** Opens a batch family link: its hash for the cookie, or why not. The token itself is never returned or recorded. */
export async function acceptShareToken(request: Request, token: string): Promise<ShareTokenResult | null> {
  const accepted = await acceptFamilyToken(request, token, liveShareHash);
  if (!accepted || "hash" in accepted) return accepted;
  return { notice: accepted.refused === "limited" ? "limited" : "ended" };
}
