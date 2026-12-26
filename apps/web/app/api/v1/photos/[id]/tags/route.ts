import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, parseSchoolNumberList, photoTagsSchema, schemaMessages, schoolNumberSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { siteUrl, workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { tagEmailService } from "@/lib/tag-email-service";
import { deliverTagEmails } from "@/lib/tags";

const tooMany = () => json({ error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) }, 400);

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
  // The limit is the photograph's, so the numbers it already has count too.
  const { data: tagged } = await auth.client.from("photo_tags").select("school_number").eq("photo_id", id).limit(MAX_TAGS_PER_PHOTO);
  const all = new Set([...(tagged ?? []).map(({ school_number }) => school_number), ...numbers]);
  if (!photoTagsSchema.safeParse([...all]).success) return tooMany();
  const { error } = await auth.client.from("photo_tags").insert(
    numbers.map((schoolNumber) => ({
      photo_id: id,
      school_number: schoolNumber,
      created_by: auth.userId,
    })),
  );
  // Another request took the last place since the count above: the database counts again as it saves.
  if (error?.code === DB_ERROR_CODES.tagsFull) return tooMany();
  if (error && error.code !== DB_ERROR_CODES.duplicate) return json({ error: error.message }, 400);
  const env = workerEnv();
  await deliverTagEmails(tagEmailService(env), env, { photoId: id, taggerId: auth.userId, site: siteUrl(request, env) });
  return json({ ok: true });
}
