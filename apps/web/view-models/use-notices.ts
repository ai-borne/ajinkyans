"use client";

import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";
import { shownNotices, SHOWN_NOTICE_KINDS } from "@/lib/notice-kinds";

// The bell's list: only notice kinds the app can word are asked for, and any other kind is dropped again here, so the
// screen never words an unknown notice as a tag.
export function useNotices(userId: string) {
  const client = useSupabase();
  const query = useNotifications(client, userId, SHOWN_NOTICE_KINDS);

  async function markRead(id: string) {
    await client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    await query.refetch();
  }

  return {
    loading: query.isLoading,
    rows: shownNotices(query.data ?? []),
    markRead,
  };
}
