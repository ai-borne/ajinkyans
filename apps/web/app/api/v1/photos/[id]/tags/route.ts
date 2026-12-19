import { DB_ERROR_CODES, parseSchoolNumberList, schoolNumberSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { siteUrl, workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { tagEmailService } from "@/lib/tag-email-service";
import { deliverTagEmails } from "@/lib/tags";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const body = (await request.json().catch(() => null)) as { schoolNumbers?: unknown } | null;
  const raw = Array.isArray(body?.schoolNumbers) ? body.schoolNumbers.join(",") : String(body?.schoolNumbers ?? "");
  const numbers = parseSchoolNumberList(raw);
  if (numbers.length === 0 || numbers.some((number) => !schoolNumberSchema.safeParse(number).success)) {
    return json({ error: apiErrors.badSchoolNumbers }, 400);
  }
  const { error } = await auth.client.from("photo_tags").insert(
    numbers.map((schoolNumber) => ({
      photo_id: id,
      school_number: schoolNumber,
      created_by: auth.userId,
    })),
  );
  if (error && error.code !== DB_ERROR_CODES.duplicate) return json({ error: error.message }, 400);
  const env = workerEnv();
  await deliverTagEmails(tagEmailService(env), env, { photoId: id, taggerId: auth.userId, site: siteUrl(request, env) });
  return json({ ok: true });
}
