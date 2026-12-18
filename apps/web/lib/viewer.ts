import { cache } from "react";
import { redirect } from "next/navigation";
import { displayNameFromGoogle, fetchCaptainReview, hasArchiveAccess, readVouchingEnabled, type Profile } from "@ajinkyans/core";
import { createSupabaseServer } from "./http";

type Viewer = {
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  vouchingEnabled: boolean;
  // Whether captains may release held photographs, read from the same database setting its guard uses. Off when unreadable.
  captainReview: boolean;
  suggestedName: string | null;
};

const signedOut: Viewer = {
  userId: null,
  email: null,
  profile: null,
  vouchingEnabled: true,
  captainReview: false,
  suggestedName: null,
};

export const getViewer = cache(async function getViewer(): Promise<Viewer> {
  const supabase = await createSupabaseServer();
  if (!supabase) return signedOut;
  const [{ data, error }, flag, captainReview] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc("vouching_enabled"),
    fetchCaptainReview(supabase),
  ]);
  const vouchingEnabled = readVouchingEnabled(flag.error ? null : flag.data);
  if (error || !data.user) return { ...signedOut, vouchingEnabled, captainReview };
  const metadata = data.user.user_metadata as { full_name?: unknown; name?: unknown };
  const suggestedName = displayNameFromGoogle(metadata.full_name ?? metadata.name);
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    profile,
    vouchingEnabled,
    captainReview,
    suggestedName,
  };
});

export async function requireVouched() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (!hasArchiveAccess(viewer.profile.status, viewer.vouchingEnabled)) redirect("/waiting");
  return viewer;
}
