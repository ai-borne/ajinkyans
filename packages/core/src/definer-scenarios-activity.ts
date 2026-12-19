import { expect } from "vitest";
import { DB_ERROR_CODES } from "./constants";
import { ids, rows, token, type Scenario } from "./definer-harness";
import { call, clearPhoto, onePhoto, pendingNote, photosBy, probeProfiles } from "./definer-scenario-kit";

// Tag emails, the upload burst limit and the family link: the definer functions that read or write photographs and notes.
const tagState = (school: string) => `select count(*)::int as notes from public.notifications
  where kind = 'photo_tag' and user_id = '${ids.victim}' and school_number = '${school}'`;
const tag = (school: string) =>
  call(`insert into public.photo_tags (photo_id, school_number, created_by) values ($1, $2, $3)`, [rows.photo, school, ids.member]);
const upload = call(
  `insert into public.photos (id, uploader_id, display_key, master_key) values ($1, $2, $3, $4)`,
  [rows.spare, ids.member, `photos/${rows.spare}/display.webp`, `photos/${rows.spare}/master.webp`],
);
const uploaded = `select count(*)::int as photos from public.photos where uploader_id = '${ids.member}'`;
const candidates = call(`select to_email from public.tag_email_candidates($1)`, [rows.photo]);
const complete = call(`select public.complete_tag_email($1, 'sent')`, [rows.note]);
const noteState = `select email_status from public.notifications where id = '${rows.note}'`;
const glance = call(`select id from public.glance_photos($1)`, [token]);
const probeNotes = (columns: string, values = "") =>
  `create temp table notifications (${columns});${values ? ` insert into notifications values ${values};` : ""}`;
const mirroredNote = `('${rows.note}', '${ids.victim}', 'photo_tag', '${rows.photo}', '1005', '${ids.member}', 'pending')`;
const noteColumns = "id uuid, user_id uuid, kind text, photo_id uuid, school_number text, actor_id uuid, email_status text";
const sentTwice = `insert into notifications (user_id, kind, actor_id, email_status)
  values ('${ids.victim}', 'photo_tag', '${ids.member}', 'sent'), ('${ids.victim}', 'photo_tag', '${ids.member}', 'sent');`;
const realLink = `insert into archive_glance (id, token_hash, created_by) values (1, '${token}', '${ids.admin}');`;
const probePhotos = "create temp table photos (uploader_id uuid, created_at timestamptz);";

export const probes: Scenario[] = [
  { name: "tag_email_candidates", actor: "member", seed: onePhoto, act: candidates, probe: probeNotes(noteColumns, mirroredNote) },
  { name: "tag_emails_sent_today", actor: "member", seed: sentTwice, act: call(`select public.tag_emails_sent_today() as n`), probe: probeNotes("actor_id uuid, kind text, email_status text, created_at timestamptz") },
  { name: "complete_tag_email", actor: "member", seed: onePhoto + pendingNote, act: complete, state: noteState, probe: probeNotes(noteColumns, mirroredNote) },
  {
    name: "notify_photo_tag", actor: "member", seed: onePhoto, act: tag("999999"), state: tagState("999999"),
    probe: probeProfiles("id uuid, school_number text, status text", `('${ids.victim}', '999999', 'vouched'), ('${ids.member}', '1001', 'vouched')`),
  },
  { name: "upload_burst_count", actor: "member", seed: photosBy(3), act: call(`select public.upload_burst_count() as n`), probe: probePhotos },
  { name: "enforce_upload_burst", actor: "member", seed: photosBy(40), act: upload, state: uploaded, probe: probePhotos },
  {
    name: "glance_photos", actor: "service", role: "service_role", seed: clearPhoto, act: glance,
    probe: `create temp table archive_glance (token_hash text); insert into archive_glance values ('${token}');`,
  },
];

export const parity: Scenario[] = [
  { name: "tag_email_candidates", actor: "member", seed: onePhoto + pendingNote, act: candidates, expect: { result: { value: [{ to_email: "victim@example.test" }] } } },
  { name: "tag_emails_sent_today", actor: "member", seed: sentTwice, act: call(`select public.tag_emails_sent_today() as n`), expect: { result: { value: [{ n: 2 }] } } },
  { name: "complete_tag_email", actor: "member", seed: onePhoto + pendingNote, act: complete, state: noteState, expect: { state: [{ email_status: "sent" }] } },
  { name: "notify_photo_tag", actor: "member", seed: onePhoto, act: tag("1005"), state: tagState("1005"), expect: { state: [{ notes: 1 }] } },
  { name: "upload_burst_count", actor: "member", seed: photosBy(3), act: call(`select public.upload_burst_count() as n`), expect: { result: { value: [{ n: 3 }] } } },
  { name: "enforce_upload_burst", actor: "member", seed: photosBy(3), act: upload, state: uploaded, expect: { state: [{ photos: 4 }] } },
  { name: "enforce_upload_burst", actor: "member", seed: photosBy(40), act: upload, state: uploaded, expect: { result: { error: expect.stringContaining(DB_ERROR_CODES.tooMany) }, state: [{ photos: 40 }] } },
  { name: "glance_photos", actor: "service", role: "service_role", seed: clearPhoto + realLink, act: glance, expect: { result: { value: [{ id: rows.photo }] } } },
  { name: "complete_tag_email", actor: "member", seed: onePhoto + pendingNote, act: call(`select public.complete_tag_email($1, 'bogus')`, [rows.note]), state: noteState, expect: { result: { error: expect.stringContaining("invalid email status") }, state: [{ email_status: "pending" }] } },
  { name: "complete_tag_email", actor: "admin", seed: onePhoto + pendingNote, act: complete, state: noteState, expect: { state: [{ email_status: "pending" }] } },
  { name: "tag_email_candidates", actor: "admin", seed: onePhoto + pendingNote, act: candidates, expect: { result: { value: [] } } },
  { name: "notify_photo_tag", actor: "member", seed: onePhoto, act: tag("1001"), state: `select count(*)::int as notes from public.notifications where kind = 'photo_tag'`, expect: { state: [{ notes: 0 }] } },
  { name: "glance_photos", actor: "service", role: "service_role", seed: clearPhoto + realLink, act: call(`select id from public.glance_photos($1)`, ["b".repeat(64)]), expect: { result: { value: [] } } },
];
