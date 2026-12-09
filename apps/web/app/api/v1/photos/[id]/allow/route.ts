import { apiErrors } from "@/content/api";
import { authedClient, json } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: apiErrors.notFound }, 404);
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const { data, error } = await auth.client
    .from("photos")
    .update({ moderation_status: "clear" })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return json({ error: apiErrors.cannotAllow }, 403);
  return json({ ok: true });
}
