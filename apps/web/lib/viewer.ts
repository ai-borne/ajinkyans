import { cache } from "react";
import { redirect } from "next/navigation";
import { hasArchiveAccess } from "@ajinkyans/core";
import { createSupabaseServer } from "./http";
import { loadViewer, signedOut, type Viewer } from "./viewer-load";

export { loadViewer, type Viewer };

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
