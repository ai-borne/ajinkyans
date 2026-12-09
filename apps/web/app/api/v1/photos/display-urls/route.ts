import { displayUrlsSchema } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { selectableDisplayPhotos } from "@/lib/display-urls";
import { workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { memberRequestAllows } from "@/lib/member-request";
import { signedGetUrl } from "@/lib/r2";

export async function POST(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth || !memberRequestAllows(request, "error" in auth ? null : auth.userId)) {
    return "error" in auth ? auth.error : json({ error: copy.errors.signInRequired }, 401);
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: apiErrors.badPhotoRequest }, 400);
  }
  const parsed = displayUrlsSchema.safeParse(payload);
  if (!parsed.success) return json({ error: apiErrors.badPhotoRequest }, 400);
  const { data, error } = await auth.client.from("photos").select("id, display_key").in("id", parsed.data.ids);
  if (error) return json({ error: apiErrors.notFound }, 400);
  const selected = selectableDisplayPhotos(parsed.data.ids, data ?? []);
  const urls: { id: string; url: string }[] = [];
  for (const item of selected) {
    const url = await signedGetUrl(workerEnv(), item.key);
    if (!url) return json({ error: apiErrors.signedUrls }, 503);
    urls.push({ id: item.id, url });
  }
  return json({ urls });
}
