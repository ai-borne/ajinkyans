import { createSupabaseServer } from "./http";

export async function unreadCount(userId: string): Promise<number> {
  const supabase = await createSupabaseServer();
  if (!supabase) return 0;
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  return count ?? 0;
}
