import { isAdmin, revokeShareLink } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { json } from "@/lib/responses";
import { prepareMemberShare } from "@/lib/share-post";

// Revokes one family link: the member's own, or any for an admin. It ends on the family side's very next request.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const prepared = await prepareMemberShare(request);
  if ("error" in prepared) return prepared.error;
  const { id } = await context.params;
  const result = await revokeShareLink(prepared.service, {
    linkId: id,
    memberId: prepared.userId,
    admin: isAdmin(prepared.role),
    now: new Date(),
  });
  if (result === "revoked") return json({ ok: true });
  if (result === "not_found") return json({ error: apiErrors.notFound }, 404);
  return json({ error: apiErrors.shareUnavailable }, 503);
}
