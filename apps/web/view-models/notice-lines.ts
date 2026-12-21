import { MEMBER_PATHS } from "@/lib/member-nav";
import { isReportNotice } from "@/lib/notice-kinds";

// One notice as the bell shows it. The screen picks the words by kind; this says who and where.
export type NoticeLine = {
  id: string;
  // One of the kinds the bell shows (lib/notice-kinds.ts).
  kind: string;
  // The liker on a like notice, when their name could be read.
  actorName: string | null;
  // The tagged school number on a tag notice.
  schoolNumber: string | null;
  // The photograph's own page, or null when there is none to open (no photograph, or one removed since). A report
  // notice opens Review instead, where the admin decides.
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
  // From the same call as the notice: the actor's name, and whether the photograph can still be opened (null: not known).
  actor_username: string | null;
  photo_openable: boolean | null;
};

// Rows must already be of the kinds the bell shows (lib/notice-kinds.ts). A photograph keeps its link unless the database
// said it cannot be opened, so a notice whose photograph was not checked never loses its link.
function hrefOf(row: NoticeRow): string | null {
  if (isReportNotice(row.kind)) return MEMBER_PATHS.review;
  return row.photo_id && row.photo_openable !== false ? `/photo/${row.photo_id}` : null;
}

export function noticeLines(rows: readonly NoticeRow[]): NoticeLine[] {
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    actorName: row.actor_id ? row.actor_username : null,
    schoolNumber: row.school_number,
    href: hrefOf(row),
    unread: row.read_at == null,
  }));
}
