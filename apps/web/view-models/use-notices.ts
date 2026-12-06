"use client";

import { useNotifications } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";

export function useNotices(userId: string) {
  const client = useSupabase();
  const query = useNotifications(client, userId);

  async function markRead(id: string) {
    await client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    await query.refetch();
  }

  return {
    loading: query.isLoading,
    rows: query.data ?? [],
    markRead,
  };
}
