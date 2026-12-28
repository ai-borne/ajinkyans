"use client";

import Link from "next/link";
import { NOTICE_KINDS, REPORT_HOLD_THRESHOLD } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { isReportNotice } from "@/lib/notice-kinds";
import type { NoticeLine } from "@/view-models/notice-lines";
import { useNotices } from "@/view-models/use-notices";
import { Button } from "./ui/button";

// Each kind's words come from the content file. The bell only ever holds the member's own notices, so a like notice
// names the liker to the uploader and nobody else, and a tag notice the tagger to the member tagged. The two report notices reach admins only and name nobody.
function sentence(line: NoticeLine): string {
  if (line.kind === NOTICE_KINDS.like) return copy.likes.notice(line.actorName ?? copy.likes.someone);
  if (line.kind === NOTICE_KINDS.report) return copy.notices.reported;
  if (line.kind === NOTICE_KINDS.reportHold) return copy.notices.reportHeld(REPORT_HOLD_THRESHOLD);
  return copy.notices.tagged(line.actorName ?? copy.likes.someone);
}

export function NotificationList({ userId }: { userId: string }) {
  const notices = useNotices(userId);
  if (notices.loading) return <p>{copy.notices.loading}</p>;
  if (notices.rows.length === 0) return <p>{copy.notices.empty}</p>;

  return (
    <ul className="grid gap-3">
      {notices.rows.map((line) => (
        <li key={line.id} className="rounded-lg border border-border-subtle bg-surface-raised p-4">
          <p>{sentence(line)}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {line.href ? (
              <Link className="touch-target text-base text-accent" href={line.href}>
                {isReportNotice(line.kind) ? copy.notices.openReview : copy.notices.open}
              </Link>
            ) : null}
            {line.unread ? (
              <Button variant="outline" onClick={() => void notices.markRead(line.id)} type="button">
                {copy.notices.markRead}
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
