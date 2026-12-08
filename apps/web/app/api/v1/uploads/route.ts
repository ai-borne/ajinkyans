import { MAX_UPLOAD_BYTES, emptyToNull, parseSchoolNumberList, readVouchingEnabled } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { workerEnv, siteUrl } from "@/lib/env";
import { authedClient, clientIp, json } from "@/lib/http";
import { reencodeWebp } from "@/lib/images";
import { deletePhotoObjects, photoObjectKeys, putPhotoObject } from "@/lib/r2";
import { deliverTagEmails } from "@/lib/tags";
import { verifyTurnstile } from "@/lib/turnstile";
import { assessUpload } from "@/lib/upload-gate";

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
  const bytes = new Uint8Array(await file.arrayBuffer());
  const assessed = assessUpload({
    profileStatus: profile?.status ?? null,
    vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data),
    size: file.size,
    bytes,
    fields: {
      captureYear: numberOrNull(form.get("captureYear")),
      batchYear: numberOrNull(form.get("batchYear")),
      house: emptyToNull(form.get("house")),
      occasion: emptyToNull(form.get("occasion")),
      occasionNote: emptyToNull(form.get("occasionNote")),
      schoolNumbers: parseSchoolNumberList(emptyToNull(form.get("schoolNumbers"))),
    },
  });
  if (!assessed.ok) return json({ error: assessed.error }, assessed.status);
  const parsed = assessed;

  let encoded: { display: Uint8Array; master: Uint8Array };
  try {
    encoded = reencodeWebp(bytes);
  } catch {
    return json({ error: apiErrors.unreadable }, 400);
  }

  const id = crypto.randomUUID();
  const keys = photoObjectKeys(id);
  try {
    await putPhotoObject(env, keys.display, encoded.display);
    await putPhotoObject(env, keys.master, encoded.master);
  } catch {
    return json({ error: apiErrors.storage }, 503);
  }

  const { error } = await auth.client.from("photos").insert({
    id,
    uploader_id: auth.userId,
    display_key: keys.display,
    master_key: keys.master,
    capture_year: parsed.fields.captureYear,
    batch_year: parsed.fields.batchYear,
    house: parsed.fields.house,
    occasion: parsed.fields.occasion,
    occasion_note: parsed.fields.occasionNote,
  });
  if (error) {
    await deletePhotoObjects(env, [keys.display, keys.master]).catch(() => undefined);
    return json({ error: error.message }, 400);
  }

  if (parsed.fields.schoolNumbers.length > 0) {
    await auth.client.from("photo_tags").insert(
      parsed.fields.schoolNumbers.map((schoolNumber) => ({
        photo_id: id,
        school_number: schoolNumber,
        created_by: auth.userId,
      })),
    );
    await deliverTagEmails(auth.client, env, id, siteUrl(request, env));
  }
  return json({ id });
}

function numberOrNull(value: FormDataEntryValue | null): number | null {
  const text = emptyToNull(value);
  if (!text) return null;
  return Number(text);
}
