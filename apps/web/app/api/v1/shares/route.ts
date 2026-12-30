import { fetchOwnShareLinks, makeShareLink, shareRequestSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { siteUrl, workerEnv } from "@/lib/env";
import { readJson } from "@/lib/limited-body";
import { json } from "@/lib/responses";
import { prepareMemberShare, shareLinkUrl } from "@/lib/share-post";

// A member's family links. POST makes a fresh link for one batch (the database refuses any other kind, ends it 72 hours
// later and caps how many are live); GET lists the member's own live links for Settings, without any token or hash.
export async function POST(request: Request) {
  const prepared = await prepareMemberShare(request);
  if ("error" in prepared) return prepared.error;
  const body = await readJson(request, shareRequestSchema);
  if (!body.ok) return json({ error: apiErrors.shareInvalid }, body.status);
  const made = await makeShareLink(prepared.service, {
    secret: prepared.secret,
    createdBy: prepared.userId,
    batchYear: body.data.batchYear,
    linkId: crypto.randomUUID(),
  });
  if (!made.ok) {
    return made.reason === "limit" ? json({ error: copy.share.familyLimit }, 429) : json({ error: apiErrors.shareUnavailable }, 503);
  }
  return json({ url: shareLinkUrl(siteUrl(request, workerEnv()), made.token), expiresAt: made.expiresAt });
}

export async function GET(request: Request) {
  const prepared = await prepareMemberShare(request);
  if ("error" in prepared) return prepared.error;
  const listed = await fetchOwnShareLinks(prepared.service, prepared.userId, new Date());
  if (!listed.ok) return json({ error: apiErrors.shareUnavailable }, 503);
  return json({ links: listed.links });
}
