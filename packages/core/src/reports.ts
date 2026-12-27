import { cleanText, textLength } from "./clean-text";
import { DB_ERROR_CODES, REPORT_NOTE_MAX, type ReportReason, type ReportResolution } from "./constants";
import type { CoreClient } from "./queries";

// "already_reported": this member already has an open report on the photograph.
// "daily_limit": this member has reported as many photographs today as the database allows.
// "note_too_long": refused before asking (the database refuses it too).
// "failed": the database refused for another reason, whose short code comes with it, or the call itself went wrong.
export type ReportResult = { ok: true } | { ok: false; reason: "already_reported" | "daily_limit" | "note_too_long" | "failed"; code?: string };
export type ResolveResult = { ok: true; resolved: number } | { ok: false; reason: "failed" };
export type ReportInput = { photoId: string; reason: ReportReason; note?: string | null };

type ReportClient = Pick<CoreClient, "rpc" | "from">;

// Only the photograph, the reason and the note are sent: the database fills in the reporter from the session, and its
// rules decide whether the report is allowed. It never tells the member who else reported.
export async function reportPhoto(client: ReportClient, input: ReportInput): Promise<ReportResult> {
  const note = cleanText(input.note);
  if (note !== null && textLength(note) > REPORT_NOTE_MAX) return { ok: false, reason: "note_too_long" };
  try {
    const { error } = await client.from("photo_reports").insert({ photo_id: input.photoId, reason: input.reason, note });
    if (!error) return { ok: true };
    const { code } = error;
    if (code === DB_ERROR_CODES.duplicate) return { ok: false, reason: "already_reported" };
    if (code === DB_ERROR_CODES.tooMany) return { ok: false, reason: "daily_limit" };
    return { ok: false, reason: "failed", code };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// Admins only (the database checks): closes every open report on the photograph, then keeps it (released if reports
// held it) or removes it. Answers how many reports it closed.
export async function resolvePhotoReports(
  client: ReportClient,
  photoId: string,
  decision: ReportResolution,
): Promise<ResolveResult> {
  try {
    const { data, error } = await client.rpc("resolve_photo_report", { p_photo_id: photoId, p_remove: decision === "remove" });
    if (error || typeof data !== "number") return { ok: false, reason: "failed" };
    return { ok: true, resolved: data };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
