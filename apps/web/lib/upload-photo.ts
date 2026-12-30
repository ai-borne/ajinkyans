import {
  CAPTURE_DAY_FIELD,
  DB_ERROR_CODES,
  emptyToNull,
  parseSchoolNumberList,
  readCaptureDay,
  readVouchingEnabled,
  type Database,
  type ModerationDecision,
} from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiErrors } from "@/content/api";
import { reportServerError } from "./diagnostics-server";
import { moderateStoredPhoto, type PhotoScorer } from "./moderate-photo";
import { discardPhotoCopies, storePhotoCopies, type PhotoStore } from "./photo-store";
import { photoObjectKeys } from "./r2";
import { json } from "./responses";
import { readUploadCopies, readUploadForm } from "./upload-form";
import type { Refusal } from "./upload-failure";
import { assessUpload, savedUploadError } from "./upload-gate";
import { joinPost, readUploadPost } from "./upload-post";
import { findSavedUpload, isDuplicateKeyError, readUploadKey, replayResult, type SavedUpload } from "./upload-replay";
import { saveUploadTags, uploadTagsMissing } from "./upload-tags";

type Session = { client: SupabaseClient<Database>; userId: string };

// Everything an upload needs from outside. The route gives it the real ones.
export type UploadWorld = {
  session: () => Promise<Session | { error: Response }>;
  store: PhotoStore;
  sendTagEmails: (photoId: string) => Promise<void>;
  scorer: PhotoScorer;
  mark: (photoId: string, status: ModerationDecision) => Promise<void>;
};

// The phone sorts a refusal by its status and reason (lib/upload-failure.ts): whether to try again, and when.
const refuse = (status: number, error: string, reason?: Refusal) => json({ error, reason }, status);

/** For what the database would not have. A limit that was met is reported: it is rare for a member, and what a stolen session runs into. */
function refuseSaved({ code, message }: { code: string; message: string }) {
  const { status, error, reason } = savedUploadError(code, message);
  if (code === DB_ERROR_CODES.uploadCheck) reportServerError({ area: "upload", step: "limit", status });
  return refuse(status, error, reason);
}

// Adds one photograph. The member's own device has already made the three copies, so this only checks them, stores them
// and saves the row: it never decodes a picture, which is what lets it fit the Workers Free plan's CPU and memory.
export async function uploadPhoto(request: Request, world: UploadWorld): Promise<Response> {
  const auth = await world.session();
  if ("error" in auth) return auth.error;
  const read = await readUploadForm(request);
  if (!read.ok) return refuse(read.status, read.error);
  const { form } = read;

  // A retry of a photograph that is already saved gets that photograph back. It stores nothing and sends nothing again, and says
  // whether the school numbers are on it, since the first answer may never have arrived.
  const replayed = async (saved: SavedUpload) =>
    json({ ...replayResult(saved), ...((await uploadTagsMissing(auth.client, saved.id, detailsOf(form).schoolNumbers)) && { tagsNotSaved: true }) });
  const key = readUploadKey(form.get("uploadKey"));
  if (!key.ok) return refuse(400, apiErrors.badUploadKey);
  const place = readUploadPost(form, key.key ?? crypto.randomUUID());
  if (!place.ok) return refuse(400, apiErrors.badUploadKey);
  if (key.key) {
    const saved = await findSavedUpload(auth.client, auth.userId, key.key);
    if (saved) return replayed(saved);
  }

  const sent = await readUploadCopies(form);
  if (!sent.ok) return refuse(sent.status, sent.error);
  const [{ data: profile }, flag, burst] = await Promise.all([
    auth.client.from("profiles").select("status").eq("id", auth.userId).maybeSingle(),
    auth.client.rpc("vouching_enabled"),
    auth.client.rpc("upload_burst_count"),
  ]);
  if (burst.error || typeof burst.data !== "number") return refuse(503, apiErrors.saveFailed);

  const captured = readCaptureDay(form.get(CAPTURE_DAY_FIELD));
  const assessed = assessUpload({
    profileStatus: profile?.status ?? null,
    vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data),
    copies: sent.copies,
    recentUploads: burst.data,
    fields: { captureYear: captured.capture_year, ...detailsOf(form) },
  });
  if (!assessed.ok) return refuse(assessed.status, assessed.error, assessed.reason);
  const { fields, copies, width, height } = assessed;

  const id = crypto.randomUUID();
  // The database counts it, for every server and every tab at once. Under the photograph's own key, so one sent again is counted once.
  const claim = await auth.client.rpc("claim_upload", { p_upload_key: key.key ?? id });
  if (claim.error) return refuseSaved(claim.error);

  // Before anything is stored, so a post that is gone leaves no files behind. The caption is saved there, once.
  const joined = await joinPost(auth.client, place.post, fields);
  if (!joined.ok) return refuse(joined.status, joined.error);

  const keys = photoObjectKeys(id);
  if (!(await storePhotoCopies(world.store, keys, copies))) return refuse(503, apiErrors.storage);

  const { error } = await auth.client.from("photos").insert({
    id,
    uploader_id: auth.userId,
    display_key: keys.display,
    master_key: keys.master,
    thumb_key: keys.thumb,
    width,
    height,
    upload_key: key.key,
    capture_year: fields.captureYear,
    capture_on: captured.capture_on,
    batch_year: fields.batchYear,
    house: fields.house,
    occasion: fields.occasion,
    post_id: joined.postId,
    position: place.post.position,
    moderation_status: "pending",
  });
  if (error) {
    await discardPhotoCopies(world.store, keys);
    // Two requests with the same key can race. The database lets one save, and the other returns that one.
    if (key.key && isDuplicateKeyError(error.code)) {
      const saved = await findSavedUpload(auth.client, auth.userId, key.key);
      if (saved) return replayed(saved);
    }
    return refuseSaved(error);
  }

  let tagsNotSaved = false;
  if (fields.schoolNumbers.length > 0) {
    tagsNotSaved = !(await saveUploadTags(auth.client, { photoId: id, userId: auth.userId, schoolNumbers: fields.schoolNumbers }));
  }
  const moderation = await moderateStoredPhoto({
    pictures: Object.values(copies),
    scorer: world.scorer,
    mark: (status) => world.mark(id, status),
  });
  // Nobody hears of a photograph before the picture check has let it through. Held, its tags wait for an admin.
  const tagged = fields.schoolNumbers.length > 0 && !tagsNotSaved;
  if (tagged && moderation === "clear") await world.sendTagEmails(id);
  if (tagsNotSaved) return json({ id, moderation, tagsNotSaved });
  return json({ id, moderation });
}

function detailsOf(form: FormData) {
  const batchYear = emptyToNull(form.get("batchYear"));
  return {
    batchYear: batchYear ? Number(batchYear) : null,
    house: emptyToNull(form.get("house")),
    occasion: emptyToNull(form.get("occasion")),
    occasionNote: emptyToNull(form.get("occasionNote")),
    schoolNumbers: parseSchoolNumberList(emptyToNull(form.get("schoolNumbers"))),
  };
}
