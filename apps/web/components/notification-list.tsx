"use client";

import Link from "next/link";
import { copy } from "@/content/copy";
import { useNotices } from "@/view-models/use-notices";
import { Button } from "./ui/button";

export function NotificationList({ userId }: { userId: string }) {
  const notices = useNotices(userId);
  if (notices.loading) return <p>{copy.notices.loading}</p>;
  if (notices.rows.length === 0) return <p>{copy.notices.empty}</p>;

  return (
    <ul className="grid gap-3">
      {notices.rows.map((row) => (
        <li key={row.id} className="rounded-lg border border-maroon-800/10 bg-white p-4">
          <p>{copy.notices.tagged(row.school_number ?? "")}</p>
          <div className="mt-3 flex gap-3">
            {row.photo_id ? (
              <Link className="text-sm text-maroon-800" href={`/photo/${row.photo_id}`}>
                {copy.notices.open}
              </Link>
            ) : null}
            {row.read_at ? null : (
              <Button size="sm" variant="outline" onClick={() => void notices.markRead(row.id)} type="button">
                {copy.notices.markRead}
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
