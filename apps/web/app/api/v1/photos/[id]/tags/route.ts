import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, addTagsSchema, parseSchoolNumberList, photoIdSchema, photoTagsSchema, removeTag, removeTagSchema, schemaMessages, schoolNumberSchema, type TagResult } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { archiveRole } from "@/lib/archive-role";
import { reportServerError } from "@/lib/diagnostics-server";
import { siteUrl, workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { readJson } from "@/lib/limited-body";
import { tagEmailService } from "@/lib/tag-email-service";
import { deliverTagEmails } from "@/lib/tags";

const tooMany = () => json({ error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) }, 400);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const body = await readJson(request, addTagsSchema);
  if (!body.ok) return json({ error: apiErrors.badSchoolNumbers }, body.status);
  const numbers = parseSchoolNumberList([body.data.schoolNumbers].flat().join(","));
  if (numbers.length === 0 || numbers.some((number) => !schoolNumberSchema.safeParse(number).success)) {
    return json({ error: apiErrors.badSchoolNumbers }, 400);
  }
  if (!photoTagsSchema.safeParse(numbers).success) return tooMany();
  // A number already on the photograph is passed over by the database as it saves, so one that another request has just added
  // does not take the others down with it. So is one whose member took themselves off this photograph. They are saved in one order, so two requests never wait for each other in a ring.
  // What comes back is only what was added, so the member is told exactly which numbers were saved and which passed over.
  const { data: added, error } = await auth.client
    .from("photo_tags")
    .upsert(
      numbers.toSorted().map((schoolNumber) => ({
        photo_id: id,
        school_number: schoolNumber,
        created_by: auth.userId,
      })),
      { onConflict: "photo_id,school_number", ignoreDuplicates: true },
    )
    .select("school_number");
  // The limit is the photograph's, so the numbers it already has count too. Only the database sees them all.
  if (error?.code === DB_ERROR_CODES.tagsFull) return tooMany();
  if (error) {
    reportServerError({ area: "tags", step: "save", code: error.code });
    return json({ error: copy.photo.tagFailed }, 400);
  }
  const env = workerEnv();
  await deliverTagEmails(tagEmailService(env), env, { photoId: id, site: siteUrl(request, env) });
  const saved = new Set(added.map(({ school_number }) => school_number));
  return json({ saved: numbers.filter((number) => saved.has(number)), skipped: numbers.filter((number) => !saved.has(number)) } satisfies TagResult);
}

// Takes one tag off, at the address that adds them, so the rate limit on that address covers it too. Whose tag it is to remove is the
// database's call (remove_tag), and it gives one answer for a tag that is somebody else's and one that is not there.
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id: photoId } = await context.params;
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  if ((await archiveRole(auth)) === null) return json({ error: apiErrors.forbidden }, 403);
  const asked = await readJson(request, removeTagSchema);
  if (!asked.ok) return json({ error: copy.photo.tagRemoveFailed }, asked.status);
  if (!photoIdSchema.safeParse(photoId).success) return json({ error: copy.photo.tagRemoveFailed }, 400);
  const removed = await removeTag(auth.client, { photoId, tagId: asked.data.tagId });
  if (removed.ok) return json({ ok: true });
  if (removed.reason === "tooMany") return json({ error: apiErrors.tooManyTagRemovals }, 429);
  if (removed.reason === "refused") return json({ error: copy.photo.tagRemoveFailed }, 403);
  reportServerError({ area: "tags", step: "remove", code: removed.code });
  return json({ error: copy.photo.tagRemoveFailed }, 400);
}
