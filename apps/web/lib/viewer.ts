import { cache } from "react";
import { redirect } from "next/navigation";
import { hasArchiveAccess } from "@ajinkyans/core";
import { createSupabaseServer } from "./http";
import { readSessionIdentity } from "./session-claims";
import { loadSignedIn, loadViewer, signedOut, type Viewer } from "./viewer-load";

export { loadViewer, type Viewer };

/** The member's own database client and who they are, made and checked once for everything one request reads. */
export const memberSession = cache(async function memberSession() {
  const supabase = await createSupabaseServer();
  return supabase ? { supabase, identity: await readSessionIdentity(supabase.auth) } : null;
});

export const getViewer = cache(async function getViewer(): Promise<Viewer> {
  const session = await memberSession();
  return session ? loadViewer(session.supabase, session.identity) : signedOut;
});

/** The landing page's question: is anyone signed in? It asks the database nothing when nobody is. */
export async function getSignedIn(): Promise<Viewer | null> {
  const supabase = await createSupabaseServer();
  return supabase ? loadSignedIn(supabase) : null;
}

export async function requireVouched() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (!hasArchiveAccess(viewer.profile.status, viewer.vouchingEnabled)) redirect("/waiting");
  return viewer;
}
