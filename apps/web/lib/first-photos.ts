import { hasArchiveAccess, type Profile } from "@ajinkyans/core";
import type { FeedCard } from "@ajinkyans/core/client";
import { readFirstPhotos } from "./photo-read";
import { isWholePageRequest } from "./placeholder-request-server";
import { getViewer, memberSession } from "./viewer";

export type FirstPhotos = { profile: Profile; photos: FeedCard[] };

/**
 * The first photographs of the Feed (no batch) or of a Batch page, for the server's own answer, read beside the member's own
 * facts so the page waits for one round trip and not two. Null when the page has to do without: it was opened by a tap inside
 * the app, nobody is signed in, this member may not see photographs, or the read failed.
 */
export async function loadFirstPhotos(batchYear: number | null): Promise<FirstPhotos | null> {
  if (!(await isWholePageRequest())) return null;
  const session = await memberSession();
  if (!session?.identity) return null;
  const [viewer, photos] = await Promise.all([getViewer(), readFirstPhotos(session.supabase, batchYear)]);
  const { profile, vouchingEnabled } = viewer;
  return photos && profile && hasArchiveAccess(profile.status, vouchingEnabled) ? { profile, photos } : null;
}
