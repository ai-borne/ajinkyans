import type { NoticeLinks } from "@ajinkyans/core";

// One notice as the bell shows it. The screen picks the words by kind; this says who and where.
export type NoticeLine = {
  id: string;
  // One of the kinds the bell shows (lib/notice-kinds.ts).
  kind: string;
  // The liker on a like notice, when their name could be read.
  actorName: string | null;
  // The tagged school number on a tag notice.
  schoolNumber: string | null;
  // The photograph's own page, or null when there is none to open (no photograph, or one removed since).
  href: string | null;
  unread: boolean;
};

type NoticeRow = {
  id: string;
  kind: string;
  photo_id: string | null;
  actor_id: string | null;
  school_number: string | null;
  read_at: string | null;
};

// Rows must already be of the kinds the bell shows (lib/notice-kinds.ts). Until it is known which photographs open
// (links is null, or its openable is), every photograph keeps its link, so a slow or failed read never hides them.
export function noticeLines(rows: readonly NoticeRow[], links: NoticeLinks | null): NoticeLine[] {
  const openable = links?.openable ?? null;
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    actorName: row.actor_id ? (links?.names.get(row.actor_id) ?? null) : null,
    schoolNumber: row.school_number,
    href: row.photo_id && (openable == null || openable.has(row.photo_id)) ? `/photo/${row.photo_id}` : null,
    unread: row.read_at == null,
  }));
}
