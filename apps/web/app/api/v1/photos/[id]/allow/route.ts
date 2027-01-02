import { apiErrors } from "@/content/api";
import { siteUrl, workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { releaseHeldPhoto } from "@/lib/release-held";
import { tagEmailService } from "@/lib/tag-email-service";
import { deliverTagEmails } from "@/lib/tags";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: apiErrors.notFound }, 404);
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const released = await releaseHeldPhoto({ client: auth.client, userId: auth.userId, photoId: id });
  if (!released.ok) return json({ error: released.error }, released.status);
  // Its tags waited with it: those who are in it hear of it now.
  const env = workerEnv();
  await deliverTagEmails(tagEmailService(env), env, { photoId: id, site: siteUrl(request, env) });
  return json({ ok: true });
}
