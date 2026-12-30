import { keptPhotosSchema, saysSessionEnded, saysSlowDown } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { authedClient, json } from "@/lib/http";
import { readJson } from "@/lib/limited-body";
import { signInRequired } from "@/lib/responses";

// Which of the photographs kept on a phone this member may not see any more, for the website and a later app. The member's own session
// asks, so the database's rule for reading photographs decides. One that was removed, one that is held, one that is not for this member
// and one that never was are all named alike, and nothing says why. It changes nothing, and is a POST only because the list is long.
export async function POST(request: Request) {
  const auth = await authedClient(request, { check: "local" });
  if ("error" in auth) return auth.error;
  const asked = await readJson(request, keptPhotosSchema);
  if (!asked.ok) return json({ error: apiErrors.badPhotoRequest }, asked.status);
  try {
    const { data, error } = await auth.client.rpc("photos_not_shown", { p_ids: asked.data.photoIds });
    if (error) throw error;
    return json({ gone: data.map(({ id }) => id) });
  } catch (error) {
    if (saysSessionEnded(error)) return signInRequired();
    if (saysSlowDown(error)) return json({ error: apiErrors.slowDown }, 429);
    return json({ error: apiErrors.feedFailed }, 503);
  }
}
