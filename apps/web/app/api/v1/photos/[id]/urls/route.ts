import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { memberRequestAllows } from "@/lib/member-request";
import { photoObjectKeys, signedGetUrl } from "@/lib/r2";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: apiErrors.notFound }, 404);
  const auth = await authedClient(request);
  if ("error" in auth || !memberRequestAllows(request, "error" in auth ? null : auth.userId)) {
    return "error" in auth ? auth.error : json({ error: copy.errors.signInRequired }, 401);
  }
  const { data: photo } = await auth.client.from("photos").select("display_key, master_key").eq("id", id).maybeSingle();
  if (!photo) return json({ error: apiErrors.notFound }, 404);
  const keys = photoObjectKeys(id);
  if (photo.display_key !== keys.display || photo.master_key !== keys.master) return json({ error: apiErrors.notFound }, 404);
  const variant = new URL(request.url).searchParams.get("variant") === "master" ? "master" : "display";
  const url = await signedGetUrl(workerEnv(), variant === "master" ? keys.master : keys.display);
  if (!url) return json({ error: apiErrors.signedUrls }, 503);
  return json({ url });
}
