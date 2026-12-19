import { NOTICE_KINDS, type NoticeKind } from "@ajinkyans/core";

// The notice kinds the bell knows how to word. A kind joins this list in the phase that gives it its own words, so a
// newer kind the database already writes (a report, from Phase 8) never shows with another kind's wording.
export const SHOWN_NOTICE_KINDS: readonly NoticeKind[] = [NOTICE_KINDS.tag, NOTICE_KINDS.like];

export function isShownNotice(kind: string): boolean {
  return (SHOWN_NOTICE_KINDS as readonly string[]).includes(kind);
}

export function shownNotices<T extends { kind: string }>(rows: readonly T[]): T[] {
  return rows.filter((row) => isShownNotice(row.kind));
}
