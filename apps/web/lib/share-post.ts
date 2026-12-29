import { apiErrors } from "@/content/api";
import { archiveRole } from "./archive-role";
import { familySecret, familyService, type FamilyDb } from "./family-service";
import { authedClient } from "./http";
import { FAMILY_LINK_PREFIX } from "./private-paths";
import { json } from "./responses";

export type MemberShare = { userId: string; role: string; service: FamilyDb; secret: string };

/**
 * What every family-link route a member calls checks first, with the member's own session: signed in, and able to open
 * the archive (vouched, or vouching off). Only then does it hand over the server's own client, which alone can touch
 * family links. A refusal is the response to send as it is.
 */
export async function prepareMemberShare(request: Request): Promise<{ error: Response } | MemberShare> {
  const auth = await authedClient(request);
  if ("error" in auth) return { error: auth.error };
  const role = await archiveRole(auth);
  if (role === null) return { error: json({ error: apiErrors.forbidden }, 403) };
  const service = familyService();
  const secret = familySecret();
  if (!service || !secret) return { error: json({ error: apiErrors.shareUnavailable }, 503) };
  return { userId: auth.userId, role, service, secret };
}

/** The address a family member opens: the site's own /s/ path and the token, nothing else. */
export function shareLinkUrl(origin: string, token: string): string {
  return `${origin}${FAMILY_LINK_PREFIX}/${token}`;
}
