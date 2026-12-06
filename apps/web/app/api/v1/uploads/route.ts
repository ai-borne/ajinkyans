import {
  MAX_UPLOAD_BYTES,
  createUploadFieldsSchema,
  detectImageKind,
  emptyToNull,
  looksLikeSvg,
  parseSchoolNumberList,
} from "@ajinkyans/core";
import { workerEnv, siteUrl } from "@/lib/env";
import { authedClient, clientIp, json } from "@/lib/http";
import { reencodeWebp } from "@/lib/images";
import { photoObjectKeys } from "@/lib/r2";
import { deliverTagEmails } from "@/lib/tags";
import { verifyTurnstile } from "@/lib/turnstile";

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
  if (!allowed) return json({ error: "Upload check failed" }, 403);

  const { data: profile } = await auth.client.from("profiles").select("status").eq("id", auth.userId).maybeSingle();
  if (profile?.status !== "vouched") return json({ error: "A vouch is required before uploading" }, 403);

  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "Choose a photograph" }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: "Photographs must be 10 MB or smaller" }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_UPLOAD_BYTES || looksLikeSvg(bytes) || !detectImageKind(bytes)) {
    return json({ error: "Use a JPEG, PNG, or WebP photograph under 10 MB" }, 400);
  }

  const parsed = createUploadFieldsSchema().safeParse({
    captureYear: numberOrNull(form.get("captureYear")),
    batchYear: numberOrNull(form.get("batchYear")),
    house: emptyToNull(form.get("house")),
    occasion: emptyToNull(form.get("occasion")),
    occasionNote: emptyToNull(form.get("occasionNote")),
    schoolNumbers: parseSchoolNumberList(emptyToNull(form.get("schoolNumbers"))),
  });
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the photograph details" }, 400);

  let encoded: { display: Uint8Array; master: Uint8Array };
  try {
    encoded = reencodeWebp(bytes);
  } catch {
    return json({ error: "Could not read that photograph" }, 400);
  }

  const id = crypto.randomUUID();
  const keys = photoObjectKeys(id);
  try {
    await env.PHOTOS_BUCKET.put(keys.display, encoded.display, { httpMetadata: { contentType: "image/webp" } });
    await env.PHOTOS_BUCKET.put(keys.master, encoded.master, { httpMetadata: { contentType: "image/webp" } });
  } catch {
    return json({ error: "Photo storage is not configured" }, 503);
  }

  const { error } = await auth.client.from("photos").insert({
    id,
    uploader_id: auth.userId,
    display_key: keys.display,
    master_key: keys.master,
    capture_year: parsed.data.captureYear,
    batch_year: parsed.data.batchYear,
    house: parsed.data.house,
    occasion: parsed.data.occasion,
    occasion_note: parsed.data.occasionNote,
  });
  if (error) {
    await env.PHOTOS_BUCKET.delete([keys.display, keys.master]).catch(() => undefined);
    const message = error.message.includes("daily upload limit")
      ? "You have reached today's upload limit of 20 photographs"
      : error.message;
    return json({ error: message }, 400);
  }

  if (parsed.data.schoolNumbers.length > 0) {
    await auth.client.from("photo_tags").insert(
      parsed.data.schoolNumbers.map((schoolNumber) => ({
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
