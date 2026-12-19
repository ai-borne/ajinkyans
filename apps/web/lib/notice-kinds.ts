import { NOTICE_KINDS, type NoticeKind } from "@ajinkyans/core";

// The notice kinds the bell knows how to word. A kind joins this list in the phase that gives it its own words, so a
// newer kind the database writes never shows with another kind's wording. The two report kinds reach admins only.
export const SHOWN_NOTICE_KINDS: readonly NoticeKind[] = [NOTICE_KINDS.tag, NOTICE_KINDS.like, NOTICE_KINDS.report, NOTICE_KINDS.reportHold];

const REPORT_NOTICE_KINDS: readonly string[] = [NOTICE_KINDS.report, NOTICE_KINDS.reportHold];

export function isShownNotice(kind: string): boolean {
  return (SHOWN_NOTICE_KINDS as readonly string[]).includes(kind);
}

// A report notice opens Review rather than the photograph, and names nobody.
export function isReportNotice(kind: string): boolean {
  return REPORT_NOTICE_KINDS.includes(kind);
}

export function shownNotices<T extends { kind: string }>(rows: readonly T[]): T[] {
  return rows.filter((row) => isShownNotice(row.kind));
}
