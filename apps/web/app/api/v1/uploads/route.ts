import { waitUntil } from "cloudflare:workers";
import { MAX_UPLOAD_BYTES, emptyToNull, parseSchoolNumberList, readCaptureDate, readVouchingEnabled } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { workerEnv, siteUrl } from "@/lib/env";
import { authedClient, clientIp, json } from "@/lib/http";
import { reencodeWebp } from "@/lib/images";
import { markPhotoModeration } from "@/lib/mark-moderation";
import { clefScorer, moderateStoredPhoto } from "@/lib/moderate-photo";
import { deletePhotoObjects, photoObjectKeys, putPhotoObject } from "@/lib/r2";
import { deliverTagEmails } from "@/lib/tags";
import { verifyTurnstile } from "@/lib/turnstile";
import { assessUpload, savedUploadError } from "@/lib/upload-gate";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const env = workerEnv();
  const form = await request.formData();
  const allowed = await verifyTurnstile({
    token: form.get("turnstileToken"),
    action: "upload",
    secret: env.TURNSTILE_SECRET ?? "",
    hostnames: env.TURNSTILE_HOSTNAMES ?? "",
    remoteIp: clientIp(request),
  });
  if (!allowed) return json({ error: apiErrors.uploadCheckFailed }, 403);

  const [{ data: profile }, flag] = await Promise.all([
    auth.client.from("profiles").select("status").eq("id", auth.userId).maybeSingle(),
    auth.client.rpc("vouching_enabled"),
  ]);
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: apiErrors.choosePhoto }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: apiErrors.tooLarge }, 400);

  const [bytes, burst] = await Promise.all([
    file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
    auth.client.rpc("upload_burst_count"),
  ]);
  if (burst.error || typeof burst.data !== "number") return json({ error: apiErrors.saveFailed }, 400);

  const captured = await readCaptureDate(bytes);
  const assessed = assessUpload({
    profileStatus: profile?.status ?? null,
    vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data),
    size: file.size,
    bytes,
    contentType: file.type,
    recentUploads: burst.data,
    fields: {
      captureYear: captured.capture_year,
      batchYear: numberOrNull(form.get("batchYear")),
      house: emptyToNull(form.get("house")),
      occasion: emptyToNull(form.get("occasion")),
      occasionNote: emptyToNull(form.get("occasionNote")),
      schoolNumbers: parseSchoolNumberList(emptyToNull(form.get("schoolNumbers"))),
    },
  });
  if (!assessed.ok) return json({ error: assessed.error }, assessed.status);

  let encoded: { display: Uint8Array; master: Uint8Array };
  try {
    encoded = reencodeWebp(bytes);
  } catch {
    return json({ error: apiErrors.unreadable }, 400);
  }

  const id = crypto.randomUUID();
  const keys = photoObjectKeys(id);
  const written: string[] = [];
  try {
    await putPhotoObject(env, keys.display, encoded.display);
    written.push(keys.display);
    await putPhotoObject(env, keys.master, encoded.master);
    written.push(keys.master);
  } catch {
    if (written.length > 0) await deletePhotoObjects(env, written).catch(() => undefined);
    return json({ error: apiErrors.storage }, 503);
  }

  const { error } = await auth.client.from("photos").insert({
    id,
    uploader_id: auth.userId,
    display_key: keys.display,
    master_key: keys.master,
    capture_year: assessed.fields.captureYear,
    capture_on: captured.capture_on,
    batch_year: assessed.fields.batchYear,
    house: assessed.fields.house,
    occasion: assessed.fields.occasion,
    occasion_note: assessed.fields.occasionNote,
    moderation_status: "pending",
  });
  if (error) {
    await deletePhotoObjects(env, written).catch(() => undefined);
    const failure = savedUploadError(error.code, error.message);
    return json({ error: failure.error }, failure.status);
  }

  if (assessed.fields.schoolNumbers.length > 0) {
    await auth.client.from("photo_tags").insert(
      assessed.fields.schoolNumbers.map((schoolNumber) => ({
        photo_id: id,
        school_number: schoolNumber,
        created_by: auth.userId,
      })),
    );
    await deliverTagEmails(auth.client, env, id, siteUrl(request, env));
  }
  waitUntil(
    moderateStoredPhoto({
      bytes: encoded.display,
      scorer: clefScorer(env.AI),
      mark: (status) => markPhotoModeration(env, id, status),
    }),
  );
  return json({ id });
}

function numberOrNull(value: FormDataEntryValue | null): number | null {
  const text = emptyToNull(value);
  if (!text) return null;
  return Number(text);
}
