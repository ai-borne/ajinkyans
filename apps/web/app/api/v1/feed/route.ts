import { readFeedRequest } from "@ajinkyans/core";
import { fetchPhotos } from "@ajinkyans/core/client";
import { apiErrors } from "@/content/api";
import { workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { withPhotoLinks } from "@/lib/photo-link";

// One page of the Feed, a Batch page or the member's own photographs, for the website and a later app. The member's own session
// reads it, so the database's rules decide what comes back. Each card then gets the link its two small pictures load by.
export async function GET(request: Request) {
  // A read, so it checks the session on this server instead of asking the sign-in service each time.
  const auth = await authedClient(request, { check: "local" });
  if ("error" in auth) return auth.error;
  const asked = readFeedRequest(new URL(request.url).searchParams);
  if (!asked) return json({ error: apiErrors.badFeedRequest }, 400);
  const { mine, ...filters } = asked;
  try {
    const cards = await fetchPhotos(auth.client, { ...filters, uploaderId: mine ? auth.userId : null });
    return json({ photos: await withPhotoLinks(workerEnv().PHOTO_LINK_SECRET, auth.userId, cards, Date.now()) });
  } catch {
    return json({ error: apiErrors.feedFailed }, 503);
  }
}
