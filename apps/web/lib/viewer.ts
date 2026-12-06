import { redirect } from "next/navigation";
import type { Profile } from "@ajinkyans/core";
import { createSupabaseServer } from "./http";

export async function getViewer(): Promise<{
  userId: string | null;
  email: string | null;
  profile: Profile | null;
}> {
  const supabase = await createSupabaseServer();
  if (!supabase) return { userId: null, email: null, profile: null };
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { userId: null, email: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  return { userId: data.user.id, email: data.user.email ?? null, profile };
}

export async function requireVouched() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (viewer.profile.status !== "vouched") redirect("/waiting");
  return viewer;
}
