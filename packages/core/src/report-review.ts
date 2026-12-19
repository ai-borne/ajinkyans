import { REPORT_REASONS, type ReportReason } from "./constants";
import { isHeldStatus } from "./moderation";
import type { CoreClient } from "./queries";

// The reads behind an admin's Review screen. Each goes through the admin's own session, so the database's rules
// decide: only admins read reports and report holds. The reporter is never read, so it can never reach a screen.

// One reported photograph as Review shows it: how many open reports, each reason with its count, and the notes.
export type ReportSummary = {
  photoId: string;
  total: number;
  reasons: { reason: ReportReason; count: number }[];
  notes: string[];
};
export type OpenReportsResult = { ok: true; reports: ReportSummary[] } | { ok: false; reason: "failed" };
export type ReportHoldsResult = { ok: true; photoIds: Set<string> } | { ok: false; reason: "failed" };
// What a Review card needs to draw a reported photograph and name it.
export type ReportedPhoto = {
  id: string;
  capture_on: string | null;
  capture_year: number | null;
  updated_at: string | null;
  held: boolean | null;
};

type ReviewClient = Pick<CoreClient, "from">;
type ReportRow = { photo_id: string; reason: string; note: string | null };

const isReason = (value: string): value is ReportReason => (REPORT_REASONS as readonly string[]).includes(value);

// Rows must come oldest first; photographs keep the order their first report arrived in.
export function summariseReports(rows: readonly ReportRow[]): ReportSummary[] {
  type Tally = { counts: Map<ReportReason, number>; notes: string[]; total: number };
  const byPhoto = new Map<string, Tally>();
  for (const row of rows) {
    if (!isReason(row.reason)) continue;
    const entry: Tally = byPhoto.get(row.photo_id) ?? { counts: new Map<ReportReason, number>(), notes: [], total: 0 };
    entry.counts.set(row.reason, (entry.counts.get(row.reason) ?? 0) + 1);
    const note = row.note?.trim();
    if (note) entry.notes.push(note);
    entry.total += 1;
    byPhoto.set(row.photo_id, entry);
  }
  return [...byPhoto].map(([photoId, entry]) => ({
    photoId,
    total: entry.total,
    reasons: REPORT_REASONS.filter((reason) => entry.counts.has(reason)).map((reason) => ({ reason, count: entry.counts.get(reason) ?? 0 })),
    notes: entry.notes,
  }));
}

export async function fetchOpenReports(client: ReviewClient): Promise<OpenReportsResult> {
  try {
    const { data, error } = await client
      .from("photo_reports")
      .select("photo_id, reason, note")
      .is("resolved_at", null)
      .order("created_at", { ascending: true });
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, reports: summariseReports(data) };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export async function fetchReportHolds(client: ReviewClient): Promise<ReportHoldsResult> {
  try {
    const { data, error } = await client.from("photo_report_holds").select("photo_id");
    if (error || !Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, photoIds: new Set(data.map((row) => row.photo_id)) };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// A photograph that cannot be read (removed, or uploaded by someone the admin has blocked) is simply not in the map;
// its reports still show, so the admin can still decide.
export async function fetchReportedPhotos(client: ReviewClient, ids: readonly string[]): Promise<Map<string, ReportedPhoto>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Map();
  try {
    const { data, error } = await client
      .from("photos")
      .select("id, capture_on, capture_year, updated_at, moderation_status")
      .in("id", wanted);
    if (error || !Array.isArray(data)) return new Map();
    return new Map(
      data.map((row) => [
        row.id,
        { id: row.id, capture_on: row.capture_on, capture_year: row.capture_year, updated_at: row.updated_at, held: isHeldStatus(row.moderation_status) },
      ] as const),
    );
  } catch {
    return new Map();
  }
}
