"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchNoticeLinks } from "@ajinkyans/core";
import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";
import { shownNotices, SHOWN_NOTICE_KINDS } from "@/lib/notice-kinds";
import { noticeLines } from "./notice-lines";

// The bell's list: only notice kinds the app can word are asked for, and any other kind is dropped again here, so the
// screen never words an unknown notice as another kind. A second read names the members the notices name (a like's
// liker) and finds which photographs can still be opened, so a removed photograph's notice shows without a link.
export function useNotices(userId: string) {
  const client = useSupabase();
  const query = useNotifications(client, userId, SHOWN_NOTICE_KINDS);
  const rows = shownNotices(query.data ?? []);
  const links = useQuery({
    queryKey: ["notice-links", userId, rows.map((row) => row.id)] as const,
    queryFn: () => fetchNoticeLinks(client, rows),
    enabled: rows.length > 0,
  });

  async function markRead(id: string) {
    await client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    await query.refetch();
  }

  return {
    loading: query.isLoading,
    rows: noticeLines(rows, links.data ?? null),
    markRead,
  };
}
