import type { SupabaseClient } from "@supabase/supabase-js";
import { displayNameFromSignIn, fetchViewerContext, readVouchingEnabled, type Database, type Profile, type SignInProvider } from "@ajinkyans/core";
import { SHOWN_NOTICE_KINDS } from "./notice-kinds";
import { readSessionIdentity, type SessionIdentity } from "./session-claims";

export type Viewer = {
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  vouchingEnabled: boolean;
  // Unread notices of the kinds the bell shows, so the header's number needs no read of its own.
  unread: number;
  suggestedName: string | null;
  /** The ways this member can sign in. */
  signIns: SignInProvider[];
};

export const signedOut: Viewer = {
  userId: null,
  email: null,
  profile: null,
  vouchingEnabled: true,
  unread: 0,
  suggestedName: null,
  signIns: [],
};

// One session check and then one call for everything a page needs about the member: their profile, the vouching flag and
// the unread count. Null when nobody is signed in, or no longer: the pass can outlast the session, and the database knows. A caller that has already checked the
// session hands over who it found.
export async function loadSignedIn(supabase: SupabaseClient<Database>, checked?: SessionIdentity | null): Promise<Viewer | null> {
  const identity = checked === undefined ? await readSessionIdentity(supabase.auth) : checked;
  if (!identity) return null;
  const context = await fetchViewerContext(supabase, SHOWN_NOTICE_KINDS);
  if (!context) return null;
  return {
    userId: identity.userId,
    email: identity.email,
    profile: context.profile,
    vouchingEnabled: context.vouchingEnabled,
    unread: context.unread,
    suggestedName: displayNameFromSignIn(identity.metadata.full_name ?? identity.metadata.name),
    signIns: identity.signIns,
  };
}

// The same for whoever is looking, signed in or not. The sign-in callback calls this on the client it just signed in with,
// so it and the page decide from the same facts.
export async function loadViewer(supabase: SupabaseClient<Database>, checked?: SessionIdentity | null): Promise<Viewer> {
  const viewer = await loadSignedIn(supabase, checked);
  if (viewer) return viewer;
  const flag = await supabase.rpc("vouching_enabled");
  return { ...signedOut, vouchingEnabled: readVouchingEnabled(flag.error ? null : flag.data) };
}
