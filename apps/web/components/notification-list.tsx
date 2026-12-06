"use client";

import Link from "next/link";
import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "./providers";
import { Button } from "./ui/button";

export function NotificationList({ userId }: { userId: string }) {
  const client = useSupabase();
  const query = useNotifications(client, userId);

  async function markRead(id: string) {
    await client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    await query.refetch();
  }

  const rows = query.data ?? [];
  if (query.isLoading) return <p>Loading notices…</p>;
  if (rows.length === 0) return <p>No notices yet.</p>;

  return (
    <ul className="grid gap-3">
      {rows.map((row) => (
        <li key={row.id} className="rounded-lg border border-maroon-800/10 bg-white p-4">
          <p>
            School No. {row.school_number} was tagged in a photograph.
          </p>
          <div className="mt-3 flex gap-3">
            {row.photo_id ? (
              <Link className="text-sm text-maroon-800" href={`/photo/${row.photo_id}`}>
                Open photograph
              </Link>
            ) : null}
            {row.read_at ? null : (
              <Button size="sm" variant="outline" onClick={() => void markRead(row.id)} type="button">
                Mark read
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
