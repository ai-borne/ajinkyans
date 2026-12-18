import { apiErrors } from "@/content/api";
import { captainReviewOn } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { releaseHeldPhoto } from "@/lib/release-held";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: apiErrors.notFound }, 404);
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const released = await releaseHeldPhoto({ client: auth.client, userId: auth.userId, photoId: id, captainReview: captainReviewOn() });
  if (!released.ok) return json({ error: released.error }, released.status);
  return json({ ok: true });
}
