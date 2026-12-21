import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  displayNameFromGoogle,
  hasArchiveAccess,
  readVouchingEnabled,
  type Database,
  type Profile,
} from "@ajinkyans/core";
import { createSupabaseServer } from "./http";
import { readSessionIdentity } from "./session-claims";

export type Viewer = {
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  vouchingEnabled: boolean;
  suggestedName: string | null;
};

const signedOut: Viewer = {
  userId: null,
  email: null,
  profile: null,
  vouchingEnabled: true,
  suggestedName: null,
};

// One session check and then, in one round, the vouching flag and the profile. The sign-in callback calls this on the
// client it just signed in with, so it and the page decide from the same facts.
export async function loadViewer(supabase: SupabaseClient<Database>): Promise<Viewer> {
  const identity = await readSessionIdentity(supabase.auth);
  if (!identity) {
    const flag = await supabase.rpc("vouching_enabled");
    return { ...signedOut, vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data) };
  }
  const [flag, { data: profile }] = await Promise.all([
    supabase.rpc("vouching_enabled"),
    supabase.from("profiles").select("*").eq("id", identity.userId).maybeSingle(),
  ]);
  return {
    userId: identity.userId,
    email: identity.email,
    profile,
    vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data),
    suggestedName: displayNameFromGoogle(identity.metadata.full_name ?? identity.metadata.name),
  };
}

export const getViewer = cache(async function getViewer(): Promise<Viewer> {
  const supabase = await createSupabaseServer();
  return supabase ? loadViewer(supabase) : signedOut;
});

export async function requireVouched() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (!hasArchiveAccess(viewer.profile.status, viewer.vouchingEnabled)) redirect("/waiting");
  return viewer;
}
