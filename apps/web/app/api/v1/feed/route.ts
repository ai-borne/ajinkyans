import { readFeedRequest, saysSessionEnded, saysSlowDown } from "@ajinkyans/core";
import { fetchPosts } from "@ajinkyans/core/client";
import { apiErrors } from "@/content/api";
import { workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { withPhotoLinks } from "@/lib/photo-link";
import { signInRequired } from "@/lib/responses";

// One page of posts for the Feed, a Batch page or Me, or one post with all its photographs, for the website and a later app. The
// member's own session reads it, so the database's rules decide what comes back. Each photograph then gets the link its two small
// pictures load by.
export async function GET(request: Request) {
  // A read, so it checks the session on this server instead of asking the sign-in service each time.
  const auth = await authedClient(request, { check: "local" });
  if ("error" in auth) return auth.error;
  const asked = readFeedRequest(new URL(request.url).searchParams);
  if (!asked) return json({ error: apiErrors.badFeedRequest }, 400);
  const { mine, ...filters } = asked;
  try {
    const posts = await fetchPosts(auth.client, { ...filters, uploaderId: mine ? auth.userId : null });
    return json({ posts: await withPhotoLinks(workerEnv().PHOTO_LINK_SECRET, auth.userId, posts, Date.now()) });
  } catch (error) {
    if (saysSessionEnded(error)) return signInRequired();
    if (saysSlowDown(error)) return json({ error: apiErrors.slowDown }, 429);
    return json({ error: apiErrors.feedFailed }, 503);
  }
}
